from __future__ import annotations

import ipaddress
import re
from datetime import datetime
from typing import Any, Literal, Optional
from urllib.parse import urlparse
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.schemas.telemetry import SlidingWindowStats

_SAFE_LOG_QUERY_RE = re.compile(r"^[A-Za-z0-9._:/\- @]*$")


def validate_safe_http_url(url: str, allow_local: bool = False) -> str:
    parsed = urlparse(url.strip())
    if parsed.scheme not in {"http", "https"} or not parsed.hostname:
        raise ValueError("URL must be a valid http:// or https:// URL with a hostname")
    host = parsed.hostname.lower()
    if not allow_local:
        if host in {"localhost", "metadata.google.internal"} or host.endswith(".local"):
            raise ValueError(f"Blocked internal/metadata host: {host}")
        try:
            ip = ipaddress.ip_address(host)
            if (
                ip.is_private
                or ip.is_loopback
                or ip.is_link_local
                or ip.is_multicast
                or ip.is_reserved
                or ip.is_unspecified
            ):
                raise ValueError(f"Blocked non-public IP target: {host}")
        except ValueError as exc:
            if "Blocked non-public IP target" in str(exc):
                raise
            # Hostname is a DNS name, not an IP literal.
    return url.strip()


class HealthCheckToolInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    project_id: UUID
    endpoint_id: Optional[UUID] = None
    target_url: Optional[str] = Field(default=None, min_length=8, max_length=1000)
    lookback_minutes: int = Field(default=60, ge=1, le=1440)
    timeout_seconds: float = Field(default=3.0, ge=0.5, le=10.0)

    @field_validator("target_url")
    @classmethod
    def check_target_url(cls, value: Optional[str]) -> Optional[str]:
        if value is not None:
            return validate_safe_http_url(value, allow_local=False)
        return value

    @model_validator(mode="after")
    def require_endpoint_or_url(self) -> "HealthCheckToolInput":
        if self.endpoint_id is None and self.target_url is None:
            raise ValueError("Either endpoint_id or target_url must be provided")
        return self


class HealthCheckToolOutput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    project_id: UUID
    endpoint_id: Optional[UUID] = None
    target_url: Optional[str] = None
    status: Literal["HEALTHY", "DEGRADED", "DOWN", "UNKNOWN"]
    status_code: Optional[int] = Field(default=None, ge=0, le=599)
    latency_ms: Optional[float] = Field(default=None, ge=0.0)
    window_stats: Optional[SlidingWindowStats] = None
    checked_at: datetime


class QueryLogsToolInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    project_id: UUID
    endpoint_id: Optional[UUID] = None
    level: Optional[Literal["DEBUG", "INFO", "WARN", "ERROR"]] = None
    search: Optional[str] = Field(default=None, max_length=120)
    lookback_minutes: int = Field(default=60, ge=1, le=1440)
    limit: int = Field(default=25, ge=1, le=100)
    timeout_seconds: float = Field(default=3.0, ge=0.5, le=10.0)

    @field_validator("search")
    @classmethod
    def check_safe_search(cls, value: Optional[str]) -> Optional[str]:
        if value is not None and not _SAFE_LOG_QUERY_RE.match(value):
            raise ValueError("search contains disallowed characters")
        return value


class LogEntry(BaseModel):
    model_config = ConfigDict(extra="forbid")

    timestamp: datetime
    level: Literal["DEBUG", "INFO", "WARN", "ERROR"]
    source: str
    message: str
    endpoint_id: Optional[UUID] = None
    correlation_id: Optional[str] = None


class QueryLogsToolOutput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    project_id: UUID
    total_returned: int = Field(..., ge=0)
    entries: list[LogEntry] = Field(default_factory=list)


class FetchTracesToolInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    project_id: UUID
    correlation_id: Optional[str] = Field(default=None, min_length=1, max_length=64, pattern=r"^[A-Za-z0-9._-]+$")
    endpoint_id: Optional[UUID] = None
    lookback_minutes: int = Field(default=60, ge=1, le=1440)
    limit: int = Field(default=20, ge=1, le=50)
    timeout_seconds: float = Field(default=3.0, ge=0.5, le=10.0)


class TraceSpan(BaseModel):
    model_config = ConfigDict(extra="forbid")

    trace_id: str
    span_id: str
    operation: str
    service: str
    status: Literal["OK", "ERROR", "TIMEOUT"]
    duration_ms: float = Field(..., ge=0.0)
    started_at: datetime
    attributes: dict[str, str] = Field(default_factory=dict)


class FetchTracesToolOutput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    project_id: UUID
    total_returned: int = Field(..., ge=0)
    spans: list[TraceSpan] = Field(default_factory=list)


class RootCauseReportToolInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    project_id: UUID
    report_id: UUID
    timeout_seconds: float = Field(default=3.0, ge=0.5, le=10.0)


class RunApiTestsToolInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    project_id: UUID
    suite_id: Optional[UUID] = None
    endpoint_id: Optional[UUID] = None
    read_only_only: Literal[True] = True
    dry_run: bool = False
    max_cases: int = Field(default=10, ge=1, le=20)
    timeout_seconds: float = Field(default=5.0, ge=1.0, le=15.0)

    @model_validator(mode="after")
    def require_suite_or_endpoint(self) -> "RunApiTestsToolInput":
        if self.suite_id is None and self.endpoint_id is None:
            raise ValueError("Either suite_id or endpoint_id must be provided")
        return self


class TestCaseExecutionSummary(BaseModel):
    model_config = ConfigDict(extra="forbid")

    test_case_id: Optional[UUID] = None
    name: str
    http_method: str = Field(..., pattern=r"^(GET|HEAD|OPTIONS|POST|PUT|PATCH|DELETE)$")
    status: Literal["PASSED", "FAILED", "ERROR", "SKIPPED"]
    http_status_code: Optional[int] = Field(default=None, ge=0, le=599)
    response_time_ms: float = Field(..., ge=0.0)
    failure_reason: Optional[str] = None


class RunApiTestsToolOutput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    project_id: UUID
    suite_id: Optional[UUID] = None
    endpoint_id: Optional[UUID] = None
    read_only_enforced: bool = True
    dry_run: bool = False
    total_executed: int = Field(..., ge=0)
    passed: int = Field(..., ge=0)
    failed: int = Field(..., ge=0)
    skipped: int = Field(default=0, ge=0)
    results: list[TestCaseExecutionSummary] = Field(default_factory=list)


class McpToolDefinition(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str
    description: str
    read_only: bool = True
    input_schema: dict[str, Any]


class McpJsonRpcRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    jsonrpc: Literal["2.0"] = "2.0"
    id: Optional[str | int] = None
    method: Literal["initialize", "ping", "tools/list", "tools/call"]
    params: dict[str, Any] = Field(default_factory=dict)


class McpJsonRpcError(BaseModel):
    model_config = ConfigDict(extra="forbid")

    code: int
    message: str
    data: Optional[dict[str, Any]] = None


class McpJsonRpcResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    jsonrpc: Literal["2.0"] = "2.0"
    id: Optional[str | int] = None
    result: Optional[dict[str, Any]] = None
    error: Optional[McpJsonRpcError] = None
