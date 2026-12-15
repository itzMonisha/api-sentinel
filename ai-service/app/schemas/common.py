from __future__ import annotations

from datetime import datetime, timezone
from enum import Enum
from typing import Generic, Optional, TypeVar
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

T = TypeVar("T")


class Severity(str, Enum):
    INFO = "INFO"
    LOW = "LOW"
    MEDIUM = "MEDIUM"
    HIGH = "HIGH"
    CRITICAL = "CRITICAL"


class AnomalyStatus(str, Enum):
    OPEN = "OPEN"
    ACKNOWLEDGED = "ACKNOWLEDGED"
    RESOLVED = "RESOLVED"
    FALSE_POSITIVE = "FALSE_POSITIVE"


class ErrorDetail(BaseModel):
    model_config = ConfigDict(extra="forbid")

    error_code: str = Field(..., min_length=2, max_length=64)
    title: str = Field(..., min_length=2, max_length=120)
    detail: str = Field(..., min_length=1, max_length=1000)
    status: int = Field(..., ge=400, le=599)
    correlation_id: Optional[str] = None
    request_id: Optional[str] = None


class ApiEnvelope(BaseModel, Generic[T]):
    success: bool = True
    data: Optional[T] = None
    message: Optional[str] = None
    error: Optional[ErrorDetail] = None
    timestamp: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    correlation_id: Optional[str] = None
    request_id: Optional[str] = None


class TimeWindowParams(BaseModel):
    model_config = ConfigDict(extra="forbid")

    project_id: UUID
    endpoint_id: Optional[UUID] = None
    lookback_minutes: int = Field(default=60, ge=1, le=1440)
