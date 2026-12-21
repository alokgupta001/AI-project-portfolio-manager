"""Structured chat transport supporting local Ollama and policy-authorized cloud models."""

import hashlib
import json
import os
import re
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation
from typing import Any, Literal, cast
from urllib.parse import quote, urlparse
from uuid import UUID

import httpx
from pydantic import BaseModel, ValidationError

from ppm_api.config import Settings
from ppm_api.modules.ai import provider as ai_provider
from ppm_api.modules.ai.adapters import CLOUD_CHAT_ORIGINS, compatible_chat_payload
from ppm_api.modules.ai.chat_schemas import ChatModelOption, ChatProvider, ChatSource
from ppm_api.modules.ai.contracts import ModelFailure
from ppm_api.modules.ai.registry import (
    ModelProfile,
    load_policy,
    trusted_json,
    valid_pinned_cloud_model,
)


class ChatEvidenceEgressDenied(Exception):
    """The turn is authorized to complete locally without cloud synthesis."""


@dataclass(frozen=True)
class ChatTarget:
    id: str
    provider: ChatProvider
    model: str
    label: str
    mode: Literal["local", "cloud"]
    credential_ref: str | None = None
    upstream_provider: str | None = None
    legacy_gemini: bool = False

    def to_option(self) -> ChatModelOption:
        return ChatModelOption(
            id=self.id,
            provider=self.provider,
            model=self.model,
            label=self.label,
            mode=self.mode,
        )


def local_origin(settings: Settings) -> str:
    endpoint = settings.chat_ollama_base_url or settings.ai_ollama_base_url
    parsed = urlparse(endpoint)
    if (
        parsed.scheme != "http"
        or parsed.hostname not in {"localhost", "127.0.0.1", "ollama", "host.docker.internal"}
        or parsed.username
        or parsed.password
        or parsed.path not in ("", "/")
        or parsed.query
        or parsed.fragment
    ):
        raise ModelFailure("CONFIGURATION")
    return endpoint.rstrip("/")


def local_model(settings: Settings) -> str:
    model = settings.chat_ollama_model or settings.ai_ollama_model
    if not (
        settings.chat_ollama_enabled
        and settings.chat_ollama_model_digest
        and re.fullmatch(r"[\w.-]+(?:/[\w.-]+)?(?::[\w.-]+)?", model, re.ASCII)
        and "cloud" not in model.casefold()
    ):
        raise ModelFailure("CONFIGURATION")
    return model


async def read(client: httpx.AsyncClient, method: str, url: str, **kwargs: Any) -> dict:
    async with client.stream(method, url, **kwargs) as response:
        response.raise_for_status()
        raw = bytearray()
        async for chunk in response.aiter_bytes():
            raw.extend(chunk)
            if len(raw) > 256_000:
                raise ModelFailure("INVALID_OUTPUT")
    try:
        result = httpx.Response(200, content=bytes(raw)).json()
    except ValueError:
        raise ModelFailure("INVALID_OUTPUT") from None
    if not isinstance(result, dict):
        raise ModelFailure("INVALID_OUTPUT")
    return result


async def require_model(client: httpx.AsyncClient, settings: Settings) -> str:
    model = local_model(settings)
    data = await read(client, "GET", local_origin(settings) + "/api/tags", timeout=4)
    tags = data.get("models")
    if not isinstance(tags, list) or not any(
        row.get("name") == model and row.get("digest") == settings.chat_ollama_model_digest
        for row in tags
        if isinstance(row, dict)
    ):
        raise ModelFailure("MODEL_NOT_INSTALLED")
    return model


def grammar(schema: dict) -> dict:
    """Keep the grammar small. Pydantic still enforces content lengths on the response."""
    for key in ("minLength", "maxLength"):
        schema.pop(key, None)
    for value in schema.values():
        if isinstance(value, dict):
            grammar(value)
        elif isinstance(value, list):
            for item in value:
                if isinstance(item, dict):
                    grammar(item)
    return schema


def cloud_schema(schema: dict, *, strict_objects: bool) -> dict:
    """Inline Pydantic $defs/$ref so cloud JSON-schema providers validate nested objects cleanly."""
    root = json.loads(json.dumps(schema))
    defs = root.pop("$defs", {})

    def expand(node: Any) -> Any:
        if isinstance(node, list):
            return [expand(item) for item in node]
        if not isinstance(node, dict):
            return node
        ref = node.get("$ref")
        if isinstance(ref, str) and ref.startswith("#/$defs/"):
            target_name = ref.removeprefix("#/$defs/")
            if target_name in defs:
                return expand(json.loads(json.dumps(defs[target_name])))
        out: dict[str, Any] = {}
        for k, v in node.items():
            if k in ("default", "title"):
                continue
            if not strict_objects and k in ("additionalProperties",):
                continue
            out[k] = expand(v)
        if out.get("type") == "array" and out.get("maxItems") == 0 and out.get("items") == {}:
            out["items"] = {"type": "string"}
        if "properties" in out:
            if strict_objects:
                out["required"] = list(out["properties"])
                out["additionalProperties"] = False
            else:
                out.setdefault("required", list(out["properties"]))
        return out

    return expand(root)


def _cloud_credential_ok(profile: ModelProfile, settings: Settings) -> str | None:
    if not (
        profile.enabled
        and profile.billing_class == "verified_free"
        and profile.free_tier_confirmed
        and profile.data_policy_confirmed
        and settings.ai_spend_limit_usd == 0
    ):
        return None
    ref = profile.credential_ref or ""
    key = os.environ.get(ref, "")
    if not key:
        return None
    if profile.credential_sha256:
        digest = hashlib.sha256(key.encode()).hexdigest()
        if digest != profile.credential_sha256:
            return None
    if profile.provider == "gemini":
        if (
            profile.model != ai_provider.GEMINI_COMPLETION_MODEL
            or ai_provider.gemini_block_reason(settings) is not None
            or key != settings.ai_api_key.get_secret_value()
        ):
            return None
    if profile.provider == "puter":
        if (
            profile.model != "gpt-4.1-mini-2025-04-14"
            or profile.upstream_provider != "openai-completion"
        ):
            return None
    if profile.provider == "openrouter":
        if not profile.model.endswith(":free") or not profile.upstream_provider:
            return None
    return ref


async def _check_openrouter_price(
    client: httpx.AsyncClient, origin: str, model: str, upstream_provider: str | None
) -> None:
    """Require a pinned free model and zero endpoint pricing before OpenRouter generation."""
    if not model.endswith(":free") or not upstream_provider:
        raise ModelFailure("SPENDING_NOT_AUTHORIZED")
    data = await read(
        client, "GET", origin + "/models/" + quote(model, safe="/:") + "/endpoints", timeout=15
    )
    metadata = data.get("data")
    endpoints = metadata.get("endpoints", []) if isinstance(metadata, dict) else []
    if not isinstance(endpoints, list) or not endpoints:
        raise ModelFailure("UNSUPPORTED_CAPABILITY")
    for endpoint in endpoints:
        prices = endpoint.get("pricing", {}) if isinstance(endpoint, dict) else {}
        if not isinstance(prices, dict) or not {"prompt", "completion"} <= prices.keys():
            raise ModelFailure("SPENDING_NOT_AUTHORIZED")
        try:
            if any(
                not Decimal(str(v)).is_finite() or Decimal(str(v)) != 0 for v in prices.values()
            ):
                raise ModelFailure("SPENDING_NOT_AUTHORIZED")
        except (InvalidOperation, TypeError, ValueError):
            raise ModelFailure("SPENDING_NOT_AUTHORIZED") from None


def _provider_label(provider: ChatProvider, model: str) -> str:
    names = {
        "ollama": "Local · Ollama",
        "gemini": "Cloud · Gemini",
        "groq": "Cloud · Groq",
        "puter": "Cloud · Puter",
        "openrouter": "Cloud · OpenRouter",
        "mistral": "Cloud · Mistral",
        "nvidia": "Cloud · NVIDIA",
    }
    return f"{names[provider]} ({model})"


def _profile_scope_ok(
    profile: ModelProfile,
    settings: Settings,
    tenant: UUID | None,
    project: UUID | None,
    sources: tuple[ChatSource, ...] = (),
) -> bool:
    """Check the call scope and each transmitted source against one egress policy snapshot."""
    if tenant is None or tenant not in profile.allowed_tenants:
        return False
    if profile.allowed_projects and (project is None or project not in profile.allowed_projects):
        return False
    egress_path = getattr(settings, "ai_egress_policy_path", None)
    if egress_path is None:
        return False
    try:
        egress = trusted_json(egress_path, settings)
    except ModelFailure:
        return False
    tenant_rules = egress.get(str(tenant))
    if not isinstance(tenant_rules, dict):
        return False

    def permits(source_project: UUID | None, *categories: str) -> bool:
        if profile.allowed_projects and source_project not in profile.allowed_projects:
            return False
        scope_key = str(source_project) if source_project is not None else "workspace"
        scope_rules = tenant_rules.get(scope_key)
        rule = scope_rules.get(profile.provider) if isinstance(scope_rules, dict) else None
        return isinstance(rule, list) and all(category in rule for category in categories)

    required = "chat:workspace" if project is None else "chat:project"
    return permits(project, required) and all(
        permits(source.project_id, "chat:project", f"chat:{source.kind}") for source in sources
    )


async def discover_targets(
    client: httpx.AsyncClient,
    settings: Settings,
    *,
    tenant: UUID | None = None,
    project: UUID | None = None,
) -> tuple[list[ChatTarget], bool]:
    """Return all currently usable chat targets plus whether any chat mode is configured."""
    targets: list[ChatTarget] = []
    any_configured = False

    if settings.chat_ollama_enabled:
        any_configured = True
        try:
            model = await require_model(client, settings)
            targets.append(
                ChatTarget(
                    id=f"ollama:{model}",
                    provider="ollama",
                    model=model,
                    label=_provider_label("ollama", model),
                    mode="local",
                )
            )
        except (httpx.HTTPError, ModelFailure):
            pass

    if (
        settings.ai_execution_mode == "hybrid"
        and settings.ai_cloud_enabled
        and settings.ai_real_calls_authorized
    ):
        try:
            policy = load_policy(settings)
        except ModelFailure:
            policy = None
        if policy is not None:
            for profile in policy.profiles:
                if profile.provider not in {
                    "gemini",
                    "groq",
                    "puter",
                    "openrouter",
                    "mistral",
                    "nvidia",
                }:
                    continue
                if profile.provider == "nvidia" and (
                    not settings.chat_nvidia_enabled
                    or profile.model != settings.chat_nvidia_model
                    or not valid_pinned_cloud_model(profile.model)
                ):
                    continue
                if not _profile_scope_ok(profile, settings, tenant, project):
                    continue
                provider = cast(ChatProvider, profile.provider)
                if profile.enabled:
                    any_configured = True
                ref = _cloud_credential_ok(profile, settings)
                if not ref:
                    continue
                target_id = f"{provider}:{profile.model}"
                if any(t.id == target_id for t in targets):
                    continue
                targets.append(
                    ChatTarget(
                        id=target_id,
                        provider=provider,
                        model=profile.model,
                        label=_provider_label(provider, profile.model),
                        mode="cloud",
                        credential_ref=ref,
                        upstream_provider=profile.upstream_provider,
                    )
                )
        if (
            settings.ai_provider == "gemini"
            and ai_provider.gemini_block_reason(settings) is None
            and not any(t.provider == "gemini" for t in targets)
        ):
            any_configured = True
            model = settings.ai_completion_model or ai_provider.GEMINI_COMPLETION_MODEL
            targets.append(
                ChatTarget(
                    id=f"gemini:{model}",
                    provider="gemini",
                    model=model,
                    label=_provider_label("gemini", model),
                    mode="cloud",
                    credential_ref="PPM_AI_API_KEY",
                    legacy_gemini=True,
                )
            )

    return targets, any_configured


async def resolve_target(
    client: httpx.AsyncClient,
    settings: Settings,
    requested_id: str | None,
    *,
    tenant: UUID | None = None,
    project: UUID | None = None,
) -> ChatTarget:
    targets, any_configured = await discover_targets(
        client, settings, tenant=tenant, project=project
    )
    if not targets:
        raise ModelFailure("CONFIGURATION" if not any_configured else "UNAVAILABLE")
    if requested_id:
        for target in targets:
            if target.id == requested_id:
                return target
        raise ModelFailure("MODEL_NOT_INSTALLED")
    return targets[0]


async def complete[T: BaseModel](
    client: httpx.AsyncClient,
    settings: Settings,
    model: str,
    system: str,
    payload: str,
    schema: type[T],
) -> T:
    result = await read(
        client,
        "POST",
        local_origin(settings) + "/api/chat",
        json=dict(
            model=model,
            stream=False,
            think=False,
            format=grammar(schema.model_json_schema()),
            keep_alive=settings.ai_ollama_keep_alive,
            messages=[dict(role="system", content=system), dict(role="user", content=payload)],
            options=dict(num_ctx=settings.ai_ollama_num_ctx, num_predict=448, temperature=0),
        ),
    )
    try:
        return schema.model_validate_json(result["message"]["content"])
    except (KeyError, TypeError, ValidationError):
        raise ModelFailure("INVALID_OUTPUT") from None


async def complete_target[T: BaseModel](
    client: httpx.AsyncClient,
    settings: Settings,
    target: ChatTarget,
    system: str,
    payload: str,
    schema: type[T],
    *,
    tenant: UUID | None = None,
    project: UUID | None = None,
    sources: tuple[ChatSource, ...] = (),
) -> T:
    if target.provider == "ollama":
        return await complete(client, settings, target.model, system, payload, schema)

    if (
        settings.ai_execution_mode != "hybrid"
        or not settings.ai_cloud_enabled
        or not settings.ai_real_calls_authorized
    ):
        raise ModelFailure("AUTHORITY_REVOKED")
    if target.legacy_gemini:
        if (
            target.provider != "gemini"
            or target.credential_ref != "PPM_AI_API_KEY"
            or settings.ai_provider != "gemini"
            or ai_provider.gemini_block_reason(settings) is not None
        ):
            raise ModelFailure("AUTHORITY_REVOKED")
        if sources:
            raise ChatEvidenceEgressDenied
    else:
        try:
            policy = load_policy(settings)
        except ModelFailure:
            raise ModelFailure("AUTHORITY_REVOKED") from None
        matching = [
            profile
            for profile in policy.profiles
            if profile.provider == target.provider
            and profile.model == target.model
            and profile.upstream_provider == target.upstream_provider
            and _cloud_credential_ok(profile, settings) == target.credential_ref
            and target.credential_ref is not None
            and _profile_scope_ok(profile, settings, tenant, project)
        ]
        if not matching or (
            target.provider == "nvidia"
            and (not settings.chat_nvidia_enabled or target.model != settings.chat_nvidia_model)
        ):
            raise ModelFailure("AUTHORITY_REVOKED")
        if sources and not any(
            _profile_scope_ok(profile, settings, tenant, project, sources) for profile in matching
        ):
            raise ChatEvidenceEgressDenied

    key = os.environ.get(target.credential_ref or "", "")
    if not key:
        raise ModelFailure("AUTHENTICATION")

    if target.provider == "gemini":
        if (
            target.model != ai_provider.GEMINI_COMPLETION_MODEL
            or ai_provider.gemini_block_reason(settings) is not None
        ):
            raise ModelFailure("SPENDING_NOT_AUTHORIZED")
        body = dict(
            systemInstruction={"parts": [{"text": system}]},
            contents=[{"role": "user", "parts": [{"text": payload}]}],
            generationConfig=dict(
                candidateCount=1,
                maxOutputTokens=448,
                temperature=0,
                thinkingConfig={"thinkingLevel": "minimal", "includeThoughts": False},
                responseMimeType="application/json",
                responseJsonSchema=cloud_schema(schema.model_json_schema(), strict_objects=False),
            ),
        )
        data = await read(
            client,
            "POST",
            f"https://generativelanguage.googleapis.com/v1beta/models/{target.model}:generateContent",
            json=body,
            headers={"x-goog-api-key": key},
            timeout=30,
        )
        try:
            parts = data["candidates"][0]["content"]["parts"]
            text = "".join(p["text"] for p in parts if not p.get("thought", False))
            return schema.model_validate_json(text)
        except (KeyError, IndexError, TypeError, ValidationError):
            raise ModelFailure("INVALID_OUTPUT") from None

    if target.provider == "puter":
        if (
            target.model != "gpt-4.1-mini-2025-04-14"
            or target.upstream_provider != "openai-completion"
        ):
            raise ModelFailure("CONFIGURATION")
        body = dict(
            interface="puter-chat-completion",
            driver="ai-chat",
            method="complete",
            args=dict(
                model=target.model,
                provider=target.upstream_provider,
                stream=False,
                normalize=True,
                max_tokens=448,
                temperature=0,
                messages=[dict(role="system", content=system), dict(role="user", content=payload)],
                outputFormat=dict(
                    type="json_schema",
                    name="ppm_chat",
                    strict=True,
                    schema=cloud_schema(schema.model_json_schema(), strict_objects=True),
                ),
            ),
        )
        data = await read(
            client,
            "POST",
            "https://api.puter.com/drivers/call",
            json=body,
            headers={"Authorization": "Bearer " + key},
            timeout=30,
        )
        if data.get("success") is False or data.get("error"):
            err = data.get("error", {})
            code = err.get("code") if isinstance(err, dict) else None
            raise ModelFailure(
                "QUOTA_EXHAUSTED"
                if code in ("insufficient_funds", "too_many_requests", "usage_limit_exceeded")
                else "UNAVAILABLE"
            )
        try:
            result = data.get("result", data)
            content = result["message"]["content"]
            return schema.model_validate_json(content)
        except (KeyError, TypeError, ValidationError):
            raise ModelFailure("INVALID_OUTPUT") from None

    if target.provider in CLOUD_CHAT_ORIGINS:
        origin = CLOUD_CHAT_ORIGINS[target.provider]
        chat_body: dict[str, Any] = dict(
            model=target.model,
            stream=False,
            temperature=0,
            messages=[dict(role="system", content=system), dict(role="user", content=payload)],
            response_format=dict(
                type="json_schema",
                json_schema=dict(
                    name="ppm_chat",
                    strict=True,
                    schema=cloud_schema(schema.model_json_schema(), strict_objects=True),
                ),
            ),
        )
        if target.provider == "groq":
            chat_body["max_completion_tokens"] = 448
            chat_body["include_reasoning"] = False
            if target.model.startswith("openai/gpt-oss-"):
                chat_body["reasoning_effort"] = "low"
            elif target.model.startswith("qwen/"):
                chat_body["reasoning_effort"] = "none"
        elif target.provider == "nvidia":
            chat_body = compatible_chat_payload(
                target.provider, target.model, system, payload, 448, chat_body["response_format"]
            )
        elif target.provider == "openrouter":
            await _check_openrouter_price(client, origin, target.model, target.upstream_provider)
            chat_body["max_tokens"] = 448
            chat_body["provider"] = dict(
                only=[target.upstream_provider],
                allow_fallbacks=False,
                require_parameters=True,
                data_collection="deny",
                zdr=True,
                max_price=dict(prompt=0, completion=0, request=0, image=0),
            )
            chat_body["reasoning"] = dict(enabled=False, exclude=True)
        else:
            chat_body["max_tokens"] = 448
        data = await read(
            client,
            "POST",
            origin + "/chat/completions",
            json=chat_body,
            headers={"Authorization": "Bearer " + key},
            timeout=30,
        )
        if target.provider == "openrouter":
            usage = data.get("usage")
            if not isinstance(usage, dict) or "cost" not in usage:
                raise ModelFailure("SPENDING_NOT_AUTHORIZED")
            try:
                if Decimal(str(usage["cost"])) != 0:
                    raise ModelFailure("SPENDING_NOT_AUTHORIZED")
            except (InvalidOperation, TypeError, ValueError):
                raise ModelFailure("SPENDING_NOT_AUTHORIZED") from None
        try:
            content = data["choices"][0]["message"]["content"]
            return schema.model_validate_json(content)
        except (KeyError, IndexError, TypeError, ValidationError):
            raise ModelFailure("INVALID_OUTPUT") from None

    raise ModelFailure("CONFIGURATION")
