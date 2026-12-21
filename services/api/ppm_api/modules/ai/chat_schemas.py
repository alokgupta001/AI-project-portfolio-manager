"""Contracts for the local and policy-authorized cloud conversational assistant."""

from typing import Literal
from uuid import UUID

from pydantic import Field

from ppm_api.modules.command.schemas import MilestoneForecast
from ppm_api.modules.documents.schemas import Strict
from ppm_api.shared.record_schemas import Kind

ChatProvider = Literal["ollama", "gemini", "groq", "puter", "openrouter", "mistral", "nvidia"]


class ChatModelOption(Strict):
    id: str
    provider: ChatProvider
    model: str
    label: str
    mode: Literal["local", "cloud"]


class ChatInput(Strict):
    question: str = Field(min_length=1, max_length=1500)
    project_id: UUID | None = None
    previous_turn: UUID | None = None
    model_id: str | None = Field(default=None, max_length=200)


class ChatStatus(Strict):
    state: Literal["ready", "disabled", "unavailable"]
    model: str | None
    default_model_id: str | None = None
    models: list[ChatModelOption] = Field(default_factory=list)


class ChatSource(Strict):
    kind: Kind | Literal["document_citation"]
    project_id: UUID
    id: UUID
    name: str
    document_id: UUID | None = None


class ChatClaim(Strict):
    text: str
    sources: list[ChatSource]


class ChatForecast(Strict):
    project_id: UUID
    forecast: MilestoneForecast


class ChatAnswer(Strict):
    turn: UUID
    provider: ChatProvider = "ollama"
    model: str
    model_id: str | None = None
    project_name: str | None
    answer: str
    claims: list[ChatClaim]
    forecasts: list[ChatForecast]
