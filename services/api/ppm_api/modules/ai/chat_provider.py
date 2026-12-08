"""Structured chat transport supporting local Ollama and policy-authorized cloud models."""

import hashlib
import json
import os
import re
from dataclasses import dataclass
from typing import Any, Literal, cast
from urllib.parse import urlparse

import httpx
from pydantic import BaseModel, ValidationError

from ppm_api.config import Settings
from ppm_api.modules.ai import provider as ai_provider
from ppm_api.modules.ai.adapters import CLOUD_CHAT_ORIGINS
from ppm_api.modules.ai.chat_schemas import ChatModelOption, ChatProvider
from ppm_api.modules.ai.contracts import ModelFailure
from ppm_api.modules.ai.registry import ModelProfile, load_policy


@dataclass(frozen=True)
class ChatTarget:
    id: str
    provider: ChatProvider
    model: str
    label: str
    mode: Literal["local", "cloud"]
    credential_ref: str | None = None
    upstream_provider: str | None = None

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
        and settings.ai_execution_mode != "disabled"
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
            ai_provider.gemini_block_reason(settings) is not None
            or key != settings.ai_api_key.get_secret_value()
        ):
            return None
    if profile.provider == "openrouter":
        if not profile.model.endswith(":free") or not profile.upstream_provider:
            return None
    return ref


def _provider_label(provider: ChatProvider, model: str) -> str:
    names = {
        "ollama": "Local · Ollama",
        "gemini": "Cloud · Gemini",
        "groq": "Cloud · Groq",
        "puter": "Cloud · Puter",
        "openrouter": "Cloud · OpenRouter",
        "mistral": "Cloud · Mistral",
    }
    return f"{names[provider]} ({model})"


async def discover_targets(
    client: httpx.AsyncClient, settings: Settings
) -> tuple[list[ChatTarget], bool]:
    """Return all currently usable chat targets plus whether any chat mode is configured."""
    targets: list[ChatTarget] = []
    any_configured = False

    if settings.chat_ollama_enabled and settings.ai_execution_mode != "disabled":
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
                }:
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
                )
            )

    return targets, any_configured


async def resolve_target(
    client: httpx.AsyncClient, settings: Settings, requested_id: str | None
) -> ChatTarget:
    targets, any_configured = await discover_targets(client, settings)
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
) -> T:
    if target.provider == "ollama":
        return await complete(client, settings, target.model, system, payload, schema)

    key = os.environ.get(target.credential_ref or "", "")
    if not key:
        raise ModelFailure("AUTHENTICATION")

    if target.provider == "gemini":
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
        body = dict(
            interface="puter-chat-completion",
            driver="ai-chat",
            method="complete",
            args=dict(
                model=target.model,
                provider=target.upstream_provider or "openai-completion",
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
            raise ModelFailure("UNAVAILABLE")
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
        try:
            content = data["choices"][0]["message"]["content"]
            return schema.model_validate_json(content)
        except (KeyError, IndexError, TypeError, ValidationError):
            raise ModelFailure("INVALID_OUTPUT") from None

    raise ModelFailure("CONFIGURATION")
