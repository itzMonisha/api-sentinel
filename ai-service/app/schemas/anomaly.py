from __future__ import annotations

from datetime import datetime
from enum import Enum
from typing import Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.common import AnomalyStatus, Severity
from app.schemas.telemetry import SlidingWindowStats


class AnomalyType(str, Enum):
    LATENCY_SPIKE = "LATENCY_SPIKE"
    ERROR_BURST = "ERROR_BURST"
    RPM_SPIKE = "RPM_SPIKE"
    SLA_DRIFT = "SLA_DRIFT"
    AVAILABILITY_DROP = "AVAILABILITY_DROP"


class AnomalyAnalyzeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    project_id: UUID
    endpoint_id: UUID
    observed_latency_ms: int = Field(..., ge=0, le=300000)
    observed_status_code: int = Field(..., ge=0, le=599)
    probe_success: bool
    recent_latencies_ms: list[int] = Field(default_factory=list, max_length=1440)
    window_stats: Optional[SlidingWindowStats] = None


class TelemetryIngestRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    project_id: UUID
    endpoint_id: UUID
    endpoint_name: str = Field(..., min_length=1, max_length=255)
    endpoint_path: str = Field(..., min_length=1, max_length=1000)
    status_code: int = Field(..., ge=0, le=599)
    latency_ms: int = Field(..., ge=0, le=300000)
    timestamp_ms: Optional[int] = Field(default=None, ge=0)
    trace_id: Optional[str] = Field(default=None, max_length=128, pattern=r"^[A-Za-z0-9._:-]*$")
    error_message: Optional[str] = Field(default=None, max_length=1000)


class AnomalyRecordSchema(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: Optional[UUID] = None
    project_id: UUID
    endpoint_id: UUID
    anomaly_type: AnomalyType
    severity: Severity
    status: AnomalyStatus = AnomalyStatus.OPEN
    anomaly_score: float = Field(..., ge=0.0, le=1.0)
    baseline_p95_ms: Optional[int] = Field(default=None, ge=0)
    observed_latency_ms: Optional[int] = Field(default=None, ge=0)
    baseline_error_rate: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    observed_error_rate: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    detection_source: str = Field(default="STATISTICAL_HYBRID", max_length=30)
    summary: str = Field(..., min_length=1, max_length=2000)
    detected_at: Optional[datetime] = None


class AnomalyAnalyzeResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    is_anomalous: bool
    anomaly_score: float = Field(..., ge=0.0, le=1.0)
    z_score: float = Field(default=0.0, ge=0.0)
    anomaly: Optional[AnomalyRecordSchema] = None
    explanation: str = Field(..., min_length=1, max_length=2000)


class TelemetryIngestResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    accepted: bool
    is_anomalous: bool
    anomaly_type: Optional[AnomalyType] = None
    anomaly_score: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    anomaly_id: Optional[UUID] = None
    alert_published: bool = False
    explanation: Optional[str] = None
    window_stats: SlidingWindowStats
