from __future__ import annotations

from datetime import datetime
from enum import Enum
from typing import Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class HttpMethodEnum(str, Enum):
    GET = "GET"
    POST = "POST"
    PUT = "PUT"
    PATCH = "PATCH"
    DELETE = "DELETE"
    HEAD = "HEAD"
    OPTIONS = "OPTIONS"


class SafeReadHttpMethodEnum(str, Enum):
    GET = "GET"
    HEAD = "HEAD"
    OPTIONS = "OPTIONS"


class BucketGranularity(str, Enum):
    ONE_MINUTE = "1m"
    FIVE_MINUTES = "5m"
    ONE_HOUR = "1h"
    ONE_DAY = "1d"


class EndpointSchema(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    project_id: UUID
    name: str = Field(..., min_length=1, max_length=255)
    url: str = Field(..., min_length=8, max_length=1000)
    http_method: HttpMethodEnum
    deprecated: bool = False
    operation_id: Optional[str] = Field(default=None, max_length=100)


class TelemetrySample(BaseModel):
    model_config = ConfigDict(extra="forbid")

    endpoint_id: UUID
    status_code: int = Field(..., ge=0, le=599)
    success: bool
    latency_ms: int = Field(..., ge=0, le=300000)
    timestamp_ms: int = Field(..., ge=0)


class SlidingWindowStats(BaseModel):
    model_config = ConfigDict(extra="forbid")

    total_count: int = Field(default=0, ge=0)
    success_count: int = Field(default=0, ge=0)
    error_count: int = Field(default=0, ge=0)
    error_rate: float = Field(default=0.0, ge=0.0, le=1.0)
    avg_latency_ms: float = Field(default=0.0, ge=0.0)
    min_latency_ms: int = Field(default=0, ge=0)
    max_latency_ms: int = Field(default=0, ge=0)
    p50_latency_ms: float = Field(default=0.0, ge=0.0)
    p95_latency_ms: float = Field(default=0.0, ge=0.0)
    p99_latency_ms: float = Field(default=0.0, ge=0.0)


class TelemetryRollupSchema(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    project_id: UUID
    endpoint_id: UUID
    bucket_granularity: BucketGranularity
    bucket_timestamp: datetime
    status: str = Field(default="HEALTHY", max_length=30)
    total_requests: int = Field(default=0, ge=0)
    success_count: int = Field(default=0, ge=0)
    error_count: int = Field(default=0, ge=0)
    avg_latency_ms: float = Field(default=0.0, ge=0.0)
    p50_latency_ms: Optional[float] = Field(default=None, ge=0.0)
    p95_latency_ms: Optional[float] = Field(default=None, ge=0.0)
    p99_latency_ms: Optional[float] = Field(default=None, ge=0.0)
    uptime_pct: Optional[float] = Field(default=None, ge=0.0, le=100.0)
