from __future__ import annotations

from typing import Any
from uuid import UUID, uuid4

from pydantic import BaseModel, ConfigDict, Field


class AssistantChatRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    project_id: UUID
    user_id: UUID
    session_id: UUID | None = None
    message: str = Field(..., min_length=1, max_length=8000)
    endpoint_id: UUID | None = None
    incident_id: UUID | None = None


class AssistantChatMessage(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: str
    content: str


class AssistantSource(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str
    source_type: str
    title: str
    score: float | None = None


class AssistantToolResult(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str
    result: dict[str, Any]


class AssistantChatResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    session_id: UUID = Field(default_factory=uuid4)
    message: str
    sources: list[AssistantSource] = Field(default_factory=list)
    tool_results: list[AssistantToolResult] = Field(default_factory=list)
    read_only_tools_only: bool = True


class AssistantSessionResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    session_id: UUID
    messages: list[AssistantChatMessage] = Field(default_factory=list)
    endpoint_id: UUID | None = None
    incident_id: UUID | None = None
