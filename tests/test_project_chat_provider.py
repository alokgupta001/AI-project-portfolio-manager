import json
from contextlib import asynccontextmanager
from types import SimpleNamespace
from typing import cast
from uuid import uuid4

import httpx
import pytest
from fastapi import Request
from ppm_api.config import Settings
from ppm_api.modules.ai import chat, chat_provider
from ppm_api.modules.ai.chat import Plan, PreviousTurn, Reply
from ppm_api.modules.ai.chat_reads import Tool
from ppm_api.modules.ai.chat_schemas import ChatInput, ChatSource
from ppm_api.modules.ai.contracts import ModelFailure


@pytest.mark.asyncio
async def test_native_chat_uses_pinned_local_model_and_validates_tool_plan():
    digest = "a" * 64
    settings = cast(
        Settings,
        SimpleNamespace(
            chat_ollama_enabled=True,
            chat_ollama_model_digest=digest,
            ai_execution_mode="disabled",
            chat_ollama_base_url="http://ollama:11434",
            chat_ollama_model="qwen3:4b",
            ai_ollama_base_url="http://127.0.0.1:11434",
            ai_ollama_model="legacy-model",
            ai_ollama_keep_alive=60,
            ai_ollama_num_ctx=4096,
        ),
    )
    model_reply = {
        "mode": "records",
        "tools": [{"name": "tasks", "open_only": True}],
        "use_previous": False,
    }

    def serve(request: httpx.Request) -> httpx.Response:
        assert request.url.host == "ollama"
        if request.url.path == "/api/tags":
            return httpx.Response(200, json={"models": [{"name": "qwen3:4b", "digest": digest}]})
        data = json.loads(request.content)
        assert data["model"] == "qwen3:4b"
        assert data["think"] is data["stream"] is False
        assert "maxLength" not in json.dumps(data["format"])
        return httpx.Response(200, json={"message": {"content": json.dumps(model_reply)}})

    async with httpx.AsyncClient(transport=httpx.MockTransport(serve)) as client:
        model = await chat_provider.require_model(client, settings)
        result = await chat_provider.complete(
            client, settings, model, "Plan only", "question", Plan
        )
        assert result.tools[0].open_only
        model_reply["tools"][0]["name"] = "write_project"
        with pytest.raises(ModelFailure, match="INVALID_OUTPUT"):
            await chat_provider.complete(client, settings, model, "Plan only", "question", Plan)
        settings.chat_ollama_model_digest = "b" * 64
        with pytest.raises(ModelFailure, match="MODEL_NOT_INSTALLED"):
            await chat_provider.require_model(client, settings)


@pytest.mark.asyncio
async def test_turn_merges_distinct_details_for_shared_evidence_ref(monkeypatch):
    pid = uuid4()

    @asynccontextmanager
    async def fake_auth(_request):
        yield object()

    async def noop(*_args, **_kwargs):
        return {}

    async def fake_complete(_client, _settings, _model, _system, _prompt, schema):
        if schema is Plan:
            return Plan(
                mode="records",
                tools=[Tool(name="health"), Tool(name="finance"), Tool(name="overview")],
                use_previous=False,
            )
        return Reply(refs=[1])

    async def fake_mentioned_tasks(self, _project_id, _question):
        return []

    async def fake_run(self, tool):
        ref = self.source("projects", pid, pid, "Portal")
        if tool.name == "finance":
            return {"money": {"ref": ref, "detail": "Finance detail"}, "summary_ref": ref}
        return {"project": {"ref": ref, "detail": "Health detail"}}

    async def fake_refresh(self, _source):
        return {}

    monkeypatch.setattr(chat, "authenticated", fake_auth)
    monkeypatch.setattr(chat.delivery, "get", noop)
    monkeypatch.setattr(chat_provider, "complete", fake_complete)
    monkeypatch.setattr(chat.Reads, "mentioned_tasks", fake_mentioned_tasks)
    monkeypatch.setattr(chat.Reads, "run", fake_run)
    monkeypatch.setattr(chat.Reads, "refresh", fake_refresh)

    reply, claims, forecasts = await chat.turn(
        cast(httpx.AsyncClient, None),
        cast(Settings, None),
        "qwen3:4b",
        ChatInput(project_id=pid, question="How are health and finances?"),
        cast(Request, None),
        "How are health and finances?",
        "Portal",
        PreviousTurn(questions=[], sources=[]),
    )
    assert reply == ""
    assert forecasts == []
    assert len(claims) == 1
    assert claims[0].text == "Health detail\nFinance detail"
    assert claims[0].text.count("Health detail") == 1


@pytest.mark.asyncio
async def test_discover_and_complete_cloud_chat_targets(tmp_path, monkeypatch):
    import hashlib
    from datetime import UTC, datetime
    from decimal import Decimal
    from uuid import uuid4

    from ppm_api.modules.ai.provider import GEMINI_COMPLETION_MODEL

    tenant_id = uuid4()
    project_id = uuid4()
    policy_file = tmp_path / "policy.json"
    egress_file = tmp_path / "egress.json"
    egress_file.write_text(
        json.dumps(
            {
                str(tenant_id): {
                    str(project_id): {
                        "groq": ["chat:project"],
                        "gemini": ["chat:project"],
                    }
                }
            }
        ),
        encoding="utf-8",
    )
    groq_key = "test-groq-secret"
    gemini_key = "test-gemini-secret"

    policy_file.write_text(
        json.dumps(
            {
                "schema_version": "model-policy-v1",
                "profiles": [
                    {
                        "id": "groq-test",
                        "provider": "groq",
                        "model": "openai/gpt-oss-20b",
                        "enabled": True,
                        "allowed_tenants": [str(tenant_id)],
                        "allowed_projects": [str(project_id)],
                        "billing_class": "verified_free",
                        "quota_scope": "groq:test",
                        "credential_ref": "PPM_TEST_GROQ_KEY",
                        "credential_sha256": hashlib.sha256(groq_key.encode()).hexdigest(),
                        "free_tier_confirmed": True,
                        "data_policy_confirmed": True,
                        "requests_per_minute": 1,
                        "requests_per_day": 10,
                        "tokens_per_minute": 8000,
                    },
                    {
                        "id": "gemini-test",
                        "provider": "gemini",
                        "model": GEMINI_COMPLETION_MODEL,
                        "enabled": True,
                        "allowed_tenants": [str(tenant_id)],
                        "allowed_projects": [str(project_id)],
                        "billing_class": "verified_free",
                        "quota_scope": "gemini:test",
                        "credential_ref": "PPM_AI_API_KEY",
                        "credential_sha256": hashlib.sha256(gemini_key.encode()).hexdigest(),
                        "free_tier_confirmed": True,
                        "data_policy_confirmed": True,
                        "requests_per_minute": 1,
                        "requests_per_day": 10,
                        "tokens_per_minute": 8000,
                    },
                ],
            }
        ),
        encoding="utf-8",
    )
    monkeypatch.setenv("PPM_TEST_GROQ_KEY", groq_key)
    monkeypatch.setenv("PPM_AI_API_KEY", gemini_key)
    settings = cast(
        Settings,
        SimpleNamespace(
            storage_root=tmp_path / "objects",
            chat_ollama_enabled=False,
            chat_ollama_model_digest="",
            chat_ollama_base_url=None,
            chat_ollama_model=None,
            ai_ollama_base_url="http://127.0.0.1:11434",
            ai_ollama_model="qwen3:1.7b",
            ai_ollama_keep_alive=60,
            ai_ollama_num_ctx=4096,
            ai_execution_mode="hybrid",
            ai_cloud_enabled=True,
            ai_real_calls_authorized=True,
            ai_provider="gemini",
            ai_completion_model=GEMINI_COMPLETION_MODEL,
            ai_embedding_model="gemini-embedding-2",
            ai_api_key=SimpleNamespace(get_secret_value=lambda: gemini_key),
            ai_spend_limit_usd=Decimal("0"),
            ai_input_usd_per_million=Decimal("0"),
            ai_output_usd_per_million=Decimal("0"),
            ai_embedding_usd_per_million=Decimal("0"),
            ai_gemini_free_tier_project="test-proj",
            ai_gemini_free_tier_confirmed_at=datetime.now(UTC),
            ai_gemini_free_tier_key_sha256=hashlib.sha256(gemini_key.encode()).hexdigest(),
            ai_gemini_daily_call_limit=20,
            ai_model_registry_path=policy_file,
            ai_egress_policy_path=egress_file,
        ),
    )

    def serve(request: httpx.Request) -> httpx.Response:
        if request.url.host == "api.groq.com":
            body = json.loads(request.content)
            assert "$defs" not in json.dumps(body["response_format"])
            return httpx.Response(
                200,
                json={
                    "choices": [
                        {
                            "message": {
                                "content": json.dumps(
                                    {
                                        "mode": "records",
                                        "tools": [{"name": "health"}],
                                        "use_previous": False,
                                    }
                                )
                            }
                        }
                    ]
                },
            )
        if request.url.host == "generativelanguage.googleapis.com":
            body = json.loads(request.content)
            assert "$defs" not in json.dumps(body["generationConfig"]["responseJsonSchema"])
            return httpx.Response(
                200,
                json={
                    "candidates": [
                        {
                            "content": {
                                "parts": [
                                    {
                                        "text": json.dumps(
                                            {
                                                "mode": "records",
                                                "tools": [{"name": "forecast"}],
                                                "use_previous": False,
                                            }
                                        )
                                    }
                                ]
                            }
                        }
                    ]
                },
            )
        raise AssertionError(f"Unexpected URL {request.url}")

    async with httpx.AsyncClient(transport=httpx.MockTransport(serve)) as client:
        # Tenant B must not see Tenant A's policy-backed Groq target
        other_targets, _ = await chat_provider.discover_targets(
            client, settings, tenant=uuid4(), project=project_id
        )
        assert all(t.id != "groq:openai/gpt-oss-20b" for t in other_targets)

        # Workspace scope (project=None) stays denied without an explicit workspace egress rule
        ws_denied, _ = await chat_provider.discover_targets(
            client, settings, tenant=tenant_id, project=None
        )
        assert all(t.id != "groq:openai/gpt-oss-20b" for t in ws_denied)

        # Workspace scope succeeds only when both allowed_projects and workspace egress allow it
        ws_policy = json.loads(policy_file.read_text(encoding="utf-8"))
        ws_policy["profiles"][0]["allowed_projects"] = []
        ws_policy_file = tmp_path / "ws-policy.json"
        ws_policy_file.write_text(json.dumps(ws_policy), encoding="utf-8")
        ws_egress = json.loads(egress_file.read_text(encoding="utf-8"))
        ws_egress[str(tenant_id)]["workspace"] = {"groq": ["chat:workspace"]}
        ws_egress_file = tmp_path / "ws-egress.json"
        ws_egress_file.write_text(json.dumps(ws_egress), encoding="utf-8")
        ws_settings = cast(
            Settings,
            SimpleNamespace(
                **(
                    settings.__dict__
                    | {
                        "ai_model_registry_path": ws_policy_file,
                        "ai_egress_policy_path": ws_egress_file,
                    }
                )
            ),
        )
        ws_allowed, _ = await chat_provider.discover_targets(
            client, ws_settings, tenant=tenant_id, project=None
        )
        assert any(t.id == "groq:openai/gpt-oss-20b" for t in ws_allowed)

        targets, configured = await chat_provider.discover_targets(
            client, settings, tenant=tenant_id, project=project_id
        )
        assert configured is True
        assert [t.id for t in targets] == [
            "groq:openai/gpt-oss-20b",
            f"gemini:{GEMINI_COMPLETION_MODEL}",
        ]
        groq_target = await chat_provider.resolve_target(
            client, settings, "groq:openai/gpt-oss-20b", tenant=tenant_id, project=project_id
        )
        groq_plan = await chat_provider.complete_target(
            client,
            settings,
            groq_target,
            "Plan only",
            "health?",
            Plan,
            tenant=tenant_id,
            project=project_id,
        )
        assert groq_plan.tools[0].name == "health"
        gemini_target = await chat_provider.resolve_target(
            client,
            settings,
            f"gemini:{GEMINI_COMPLETION_MODEL}",
            tenant=tenant_id,
            project=project_id,
        )
        gemini_plan = await chat_provider.complete_target(
            client,
            settings,
            gemini_target,
            "Plan only",
            "forecast?",
            Plan,
            tenant=tenant_id,
            project=project_id,
        )
        assert gemini_plan.tools[0].name == "forecast"

        fact = ChatSource(kind="work_items", project_id=project_id, id=uuid4(), name="Plan")
        with pytest.raises(chat_provider.ChatEvidenceEgressDenied):
            await chat_provider.complete_target(
                client,
                settings,
                groq_target,
                "Plan",
                "health?",
                Plan,
                tenant=tenant_id,
                project=project_id,
                sources=(fact,),
            )
        policy = json.loads(egress_file.read_text(encoding="utf-8"))
        scope = policy[str(tenant_id)][str(project_id)]
        scope["groq"].append("chat:work_items")
        egress_file.write_text(json.dumps(policy), encoding="utf-8")
        accepted = await chat_provider.complete_target(
            client,
            settings,
            groq_target,
            "Plan",
            "health?",
            Plan,
            tenant=tenant_id,
            project=project_id,
            sources=(fact,),
        )
        assert accepted.tools[0].name == "health"
        foreign_fact = fact.model_copy(update={"project_id": uuid4()})
        with pytest.raises(chat_provider.ChatEvidenceEgressDenied):
            await chat_provider.complete_target(
                client,
                settings,
                groq_target,
                "Plan",
                "health?",
                Plan,
                tenant=tenant_id,
                project=project_id,
                sources=(foreign_fact,),
            )
        scope["groq"] = ["unrelated:data"]
        egress_file.write_text(json.dumps(policy), encoding="utf-8")
        with pytest.raises(ModelFailure, match="AUTHORITY_REVOKED"):
            await chat_provider.complete_target(
                client,
                settings,
                groq_target,
                "Plan",
                "health?",
                Plan,
                tenant=tenant_id,
                project=project_id,
                sources=(fact,),
            )
        legacy_settings = cast(
            Settings,
            SimpleNamespace(
                **(vars(settings) | {"ai_model_registry_path": tmp_path / "missing.json"})
            ),
        )
        legacy = await chat_provider.resolve_target(
            client,
            legacy_settings,
            f"gemini:{GEMINI_COMPLETION_MODEL}",
            tenant=tenant_id,
            project=project_id,
        )
        assert legacy.legacy_gemini
        plan = await chat_provider.complete_target(
            client,
            legacy_settings,
            legacy,
            "Plan",
            "forecast?",
            Plan,
            tenant=tenant_id,
            project=project_id,
        )
        assert plan.tools[0].name == "forecast"
        with pytest.raises(chat_provider.ChatEvidenceEgressDenied):
            await chat_provider.complete_target(
                client,
                legacy_settings,
                legacy,
                "Plan",
                "forecast?",
                Plan,
                tenant=tenant_id,
                project=project_id,
                sources=(fact,),
            )


@pytest.mark.asyncio
async def test_cloud_chat_blocks_unconfirmed_gemini_and_paid_openrouter(tmp_path, monkeypatch):
    import hashlib
    from datetime import UTC, datetime
    from decimal import Decimal
    from uuid import uuid4

    from ppm_api.modules.ai.contracts import ModelFailure
    from ppm_api.modules.ai.provider import GEMINI_COMPLETION_MODEL

    tenant_id = uuid4()
    project_id = uuid4()
    gemini_key = "test-gemini-secret"
    or_key = "test-openrouter-secret"
    nv_key = "test-nvidia-secret"
    policy_file = tmp_path / "policy.json"
    egress_file = tmp_path / "egress.json"
    egress_file.write_text(
        json.dumps(
            {
                str(tenant_id): {
                    str(project_id): {
                        "gemini": ["chat:project"],
                        "openrouter": ["chat:project"],
                        "nvidia": ["chat:project"],
                    }
                }
            }
        ),
        encoding="utf-8",
    )
    policy_file.write_text(
        json.dumps(
            {
                "schema_version": "model-policy-v1",
                "profiles": [
                    {
                        "id": "gemini-wrong-model",
                        "provider": "gemini",
                        "model": "gemini-2.5-pro",
                        "enabled": True,
                        "allowed_tenants": [str(tenant_id)],
                        "allowed_projects": [str(project_id)],
                        "billing_class": "verified_free",
                        "quota_scope": "gemini:test",
                        "credential_ref": "PPM_AI_API_KEY",
                        "credential_sha256": hashlib.sha256(gemini_key.encode()).hexdigest(),
                        "free_tier_confirmed": True,
                        "data_policy_confirmed": True,
                        "requests_per_minute": 1,
                        "requests_per_day": 10,
                        "tokens_per_minute": 8000,
                    },
                    {
                        "id": "openrouter-free",
                        "provider": "openrouter",
                        "model": "meta-llama/llama-3.3-70b-instruct:free",
                        "upstream_provider": "chutes",
                        "enabled": True,
                        "allowed_tenants": [str(tenant_id)],
                        "allowed_projects": [str(project_id)],
                        "billing_class": "verified_free",
                        "quota_scope": "openrouter:test",
                        "credential_ref": "PPM_TEST_OR_KEY",
                        "credential_sha256": hashlib.sha256(or_key.encode()).hexdigest(),
                        "free_tier_confirmed": True,
                        "data_policy_confirmed": True,
                        "requests_per_minute": 1,
                        "requests_per_day": 10,
                        "tokens_per_minute": 8000,
                    },
                    {
                        "id": "nvidia-moving",
                        "provider": "nvidia",
                        "model": "moving-latest",
                        "enabled": True,
                        "allowed_tenants": [str(tenant_id)],
                        "allowed_projects": [str(project_id)],
                        "billing_class": "verified_free",
                        "quota_scope": "nvidia:test",
                        "credential_ref": "PPM_TEST_NV_KEY",
                        "credential_sha256": hashlib.sha256(nv_key.encode()).hexdigest(),
                        "free_tier_confirmed": True,
                        "data_policy_confirmed": True,
                        "requests_per_minute": 1,
                        "requests_per_day": 10,
                        "tokens_per_minute": 8000,
                    },
                ],
            }
        ),
        encoding="utf-8",
    )
    monkeypatch.setenv("PPM_AI_API_KEY", gemini_key)
    monkeypatch.setenv("PPM_TEST_OR_KEY", or_key)
    monkeypatch.setenv("PPM_TEST_NV_KEY", nv_key)
    settings = cast(
        Settings,
        SimpleNamespace(
            storage_root=tmp_path / "objects",
            chat_ollama_enabled=False,
            chat_ollama_model_digest="",
            chat_ollama_base_url=None,
            chat_ollama_model=None,
            chat_nvidia_enabled=True,
            chat_nvidia_model="moving-latest",
            ai_ollama_base_url="http://127.0.0.1:11434",
            ai_ollama_model="qwen3:1.7b",
            ai_ollama_keep_alive=60,
            ai_ollama_num_ctx=4096,
            ai_execution_mode="hybrid",
            ai_cloud_enabled=True,
            ai_real_calls_authorized=True,
            ai_provider="gemini",
            ai_completion_model=GEMINI_COMPLETION_MODEL,
            ai_embedding_model="gemini-embedding-2",
            ai_api_key=SimpleNamespace(get_secret_value=lambda: gemini_key),
            ai_spend_limit_usd=Decimal("1"),
            ai_input_usd_per_million=Decimal("0"),
            ai_output_usd_per_million=Decimal("0"),
            ai_embedding_usd_per_million=Decimal("0"),
            ai_gemini_free_tier_project="test-proj",
            ai_gemini_free_tier_confirmed_at=datetime.now(UTC),
            ai_gemini_free_tier_key_sha256=hashlib.sha256(gemini_key.encode()).hexdigest(),
            ai_gemini_daily_call_limit=20,
            ai_model_registry_path=policy_file,
            ai_egress_policy_path=egress_file,
        ),
    )

    def paid_endpoint(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/endpoints"):
            return httpx.Response(
                200,
                json={"data": {"endpoints": [{"pricing": {"prompt": "0.001", "completion": "0"}}]}},
            )
        raise AssertionError("Completion must not be called when OpenRouter pricing is non-zero")

    async with httpx.AsyncClient(transport=httpx.MockTransport(paid_endpoint)) as client:
        targets, _ = await chat_provider.discover_targets(
            client, settings, tenant=tenant_id, project=project_id
        )
        # Positive spend blocks Gemini; non-zero spend also disables _cloud_credential_ok
        assert targets == []
        settings_zero = cast(
            Settings,
            SimpleNamespace(**(settings.__dict__ | {"ai_spend_limit_usd": Decimal("0")})),
        )
        targets, _ = await chat_provider.discover_targets(
            client, settings_zero, tenant=tenant_id, project=project_id
        )
        # Wrong Gemini model and unpinned NVIDIA model fail closed;
        # only OpenRouter + fallback exact Gemini remain
        assert [t.id for t in targets] == [
            "openrouter:meta-llama/llama-3.3-70b-instruct:free",
            f"gemini:{GEMINI_COMPLETION_MODEL}",
        ]
        with pytest.raises(ModelFailure) as unknown_err:
            await chat_provider.resolve_target(
                client, settings_zero, "gemini:gemini-2.5-pro", tenant=tenant_id, project=project_id
            )
        assert unknown_err.value.code == "MODEL_NOT_INSTALLED"
        or_target = await chat_provider.resolve_target(
            client,
            settings_zero,
            "openrouter:meta-llama/llama-3.3-70b-instruct:free",
            tenant=tenant_id,
            project=project_id,
        )
        with pytest.raises(ModelFailure) as spend_err:
            await chat_provider.complete_target(
                client,
                settings_zero,
                or_target,
                "Plan",
                "?",
                Plan,
                tenant=tenant_id,
                project=project_id,
            )
        assert spend_err.value.code == "SPENDING_NOT_AUTHORIZED"
