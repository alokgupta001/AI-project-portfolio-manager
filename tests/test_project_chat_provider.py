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
from ppm_api.modules.ai.chat_schemas import ChatInput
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
