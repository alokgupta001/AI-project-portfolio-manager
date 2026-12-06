"""Contracts for the local conversational assistant."""

from typing import Literal
from uuid import UUID

from pydantic import Field

from ppm_api.modules.command.schemas import MilestoneForecast
from ppm_api.modules.documents.schemas import Strict
from ppm_api.shared.record_schemas import Kind


class ChatInput(Strict):
    question: str = Field(min_length=1, max_length=1500)
    project_id: UUID | None = None
    previous_turn: UUID | None = None


class ChatStatus(Strict):
    state: Literal["ready", "disabled", "unavailable"]
    model: str | None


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
    provider: Literal["ollama"] = "ollama"
    model: str
    project_name: str | None
    answer: str
    claims: list[ChatClaim]
    forecasts: list[ChatForecast]
