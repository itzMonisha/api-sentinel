from __future__ import annotations

from datetime import datetime
from typing import Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator


class EvidenceCitation(BaseModel):
    model_config = ConfigDict(extra="forbid")

    source_type: str = Field(..., pattern="^(HEALTH_RECORD|SECURITY_FINDING|TEST_RESULT|OPENAPI_SPEC|PAST_FIX)$")
    record_id: str = Field(..., min_length=1, max_length=64)
    summary: str = Field(..., min_length=1, max_length=500)


class RootCauseAnalyzeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    project_id: UUID
    incident_id: Optional[UUID] = None
    anomaly_id: Optional[UUID] = None
    endpoint_id: Optional[UUID] = None
    trace_id: Optional[str] = Field(default=None, min_length=1, max_length=128, pattern=r"^[A-Za-z0-9._:-]+$")
    failure_summary: Optional[str] = Field(default=None, max_length=4000)
    lookback_minutes: int = Field(default=60, ge=1, le=1440)

    @model_validator(mode="after")
    def require_analysis_target(self) -> "RootCauseAnalyzeRequest":
        if not any((self.incident_id, self.anomaly_id, self.trace_id, self.endpoint_id)):
            raise ValueError("Provide an incident, anomaly, trace ID, or endpoint ID")
        return self


class RootCauseReportSchema(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: Optional[UUID] = None
    project_id: UUID
    incident_id: Optional[UUID] = None
    endpoint_id: Optional[UUID] = None
    anomaly_id: Optional[UUID] = None
    trace_id: Optional[str] = None
    status: str = Field(default="COMPLETED", max_length=30)
    probable_root_cause: str = Field(..., min_length=1, max_length=4000)
    summary: str = Field(..., min_length=1, max_length=4000)
    contributing_factors: list[str] = Field(default_factory=list, max_length=20)
    evidence_citations: list[EvidenceCitation] = Field(default_factory=list, max_length=25)
    recommended_remediations: list[str] = Field(default_factory=list, max_length=20)
    similar_incident_ids: list[str] = Field(default_factory=list, max_length=10)
    confidence_score: float = Field(..., ge=0.0, le=1.0)
    model_used: str = Field(default="deterministic-fallback", max_length=100)


class IncidentFixHistorySchema(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: Optional[UUID] = None
    project_id: UUID
    incident_id: UUID
    endpoint_id: Optional[UUID] = None
    rca_report_id: Optional[UUID] = None
    status: str = Field(default="RESOLVED", max_length=30)
    fix_summary: str = Field(..., min_length=1, max_length=2000)
    root_cause_category: Optional[str] = Field(default=None, max_length=80)
    action_taken: str = Field(..., min_length=1, max_length=4000)
    verification_status: str = Field(default="UNVERIFIED", max_length=30)
    time_to_resolve_ms: Optional[int] = Field(default=None, ge=0)
    created_at: Optional[datetime] = None
