import json
from types import SimpleNamespace
from typing import cast

import httpx
import pytest
from ppm_api.config import Settings
from ppm_api.modules.ai import chat_provider
from ppm_api.modules.ai.chat import Plan
from ppm_api.modules.ai.contracts import ModelFailure


@pytest.mark.asyncio
async def test_native_chat_uses_pinned_local_model_and_validates_tool_plan():
    digest = "a" * 64
    settings = cast(
        Settings,
        SimpleNamespace(
            chat_ollama_enabled=True,
            chat_ollama_model_digest=digest,
            ai_execution_mode="local_only",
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
