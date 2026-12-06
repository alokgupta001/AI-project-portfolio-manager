"""Local-only structured chat transport for the conversational assistant."""

import re
from typing import Any
from urllib.parse import urlparse

import httpx
from pydantic import BaseModel, ValidationError

from ppm_api.config import Settings
from ppm_api.modules.ai.contracts import ModelFailure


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
            if len(raw) > 96_000:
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
