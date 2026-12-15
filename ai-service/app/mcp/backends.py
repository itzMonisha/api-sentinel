from __future__ import annotations

import logging
import time
from datetime import datetime, timezone
from typing import Any, Optional, Protocol
from uuid import UUID

import httpx

from app.core.context import get_correlation_id, get_request_id
from app.redis_helpers.sliding_window import AsyncSlidingWindowMetrics
from app.schemas.mcp import (
    FetchTracesToolInput,
    FetchTracesToolOutput,
    HealthCheckToolInput,
    HealthCheckToolOutput,
    LogEntry,
    QueryLogsToolInput,
    QueryLogsToolOutput,
    RunApiTestsToolInput,
    RunApiTestsToolOutput,
    RootCauseReportToolInput,
    TestCaseExecutionSummary,
    TraceSpan,
)
from app.schemas.rca import RootCauseAnalyzeRequest
from app.schemas.telemetry import SlidingWindowStats

logger = logging.getLogger("api_sentinel.mcp.backend")


class SentinelBackendProvider(Protocol):
    """Backend operations for telemetry, logs, traces, tests, and anomaly persistence."""

    async def probe_health(self, params: HealthCheckToolInput) -> HealthCheckToolOutput: ...

    async def query_logs(self, params: QueryLogsToolInput) -> QueryLogsToolOutput: ...

    async def fetch_traces(self, params: FetchTracesToolInput) -> FetchTracesToolOutput: ...

    async def fetch_root_cause_report(self, params: RootCauseReportToolInput) -> dict[str, Any]: ...

    async def run_read_only_api_tests(self, params: RunApiTestsToolInput) -> RunApiTestsToolOutput: ...

    async def persist_anomaly(self, payload: dict[str, Any]) -> dict[str, Any]: ...

    async def fetch_root_cause_context(self, params: RootCauseAnalyzeRequest) -> dict[str, Any]: ...

    async def persist_root_cause_report(self, payload: dict[str, Any]) -> dict[str, Any]: ...

    async def fetch_assistant_context(
        self,
        project_id: UUID,
        endpoint_id: UUID | None,
        incident_id: UUID | None,
    ) -> dict[str, Any]: ...


class HttpSentinelBackendProvider:
    """Async HTTP + Redis backend provider communicating with Spring Boot & Redis pools."""

    def __init__(
        self,
        http_client: httpx.AsyncClient,
        backend_base_url: str,
        internal_service_token: str,
        sliding_window: Optional[AsyncSlidingWindowMetrics] = None,
    ) -> None:
        self._http = http_client
        self._base_url = backend_base_url.rstrip("/")
        self._token = internal_service_token
        self._sliding_window = sliding_window

    def _internal_headers(self, project_id: UUID) -> dict[str, str]:
        return {
            "Accept": "application/json",
            "X-Sentinel-Internal-Token": self._token,
            "X-Sentinel-Project-Id": str(project_id),
            "X-Correlation-ID": get_correlation_id(),
            "X-Request-ID": get_request_id(),
        }

    async def probe_health(self, params: HealthCheckToolInput) -> HealthCheckToolOutput:
        window_stats: Optional[SlidingWindowStats] = None
        if params.endpoint_id and self._sliding_window is not None:
            try:
                window_stats = await self._sliding_window.get_window_stats(
                    str(params.endpoint_id),
                    lookback_seconds=params.lookback_minutes * 60,
                )
            except Exception as exc:
                logger.debug("Sliding window lookup skipped: %s", exc)

        status_code: Optional[int] = None
        latency_ms: Optional[float] = None
        status = "UNKNOWN"

        if params.target_url:
            start_ns = time.perf_counter_ns()
            try:
                resp = await self._http.get(
                    params.target_url,
                    timeout=params.timeout_seconds,
                    follow_redirects=False,
                )
                latency_ms = round((time.perf_counter_ns() - start_ns) / 1_000_000, 2)
                status_code = resp.status_code
                if 200 <= status_code < 400:
                    status = "HEALTHY"
                elif 400 <= status_code < 500:
                    status = "DEGRADED"
                else:
                    status = "DOWN"
            except httpx.TimeoutException:
                latency_ms = round((time.perf_counter_ns() - start_ns) / 1_000_000, 2)
                status = "DOWN"
            except httpx.HTTPError:
                latency_ms = round((time.perf_counter_ns() - start_ns) / 1_000_000, 2)
                status = "DOWN"
        elif window_stats and window_stats.total_count > 0:
            latency_ms = window_stats.p95_latency_ms
            status = "HEALTHY" if window_stats.error_rate < 0.05 else ("DEGRADED" if window_stats.error_rate < 0.5 else "DOWN")

        return HealthCheckToolOutput(
            project_id=params.project_id,
            endpoint_id=params.endpoint_id,
            target_url=params.target_url,
            status=status,
            status_code=status_code,
            latency_ms=latency_ms,
            window_stats=window_stats,
            checked_at=datetime.now(timezone.utc),
        )

    async def query_logs(self, params: QueryLogsToolInput) -> QueryLogsToolOutput:
        query_params: dict[str, Any] = {
            "lookbackMinutes": params.lookback_minutes,
            "limit": params.limit,
        }
        if params.endpoint_id:
            query_params["endpointId"] = str(params.endpoint_id)
        if params.level:
            query_params["level"] = params.level
        if params.search:
            query_params["search"] = params.search

        resp = await self._http.get(
            f"{self._base_url}/api/v1/internal/ai/context/projects/{params.project_id}/logs",
            params=query_params,
            headers=self._internal_headers(params.project_id),
            timeout=params.timeout_seconds,
        )
        resp.raise_for_status()
        data = resp.json().get("data", [])
        entries = [LogEntry.model_validate(item) for item in data[: params.limit]]
        return QueryLogsToolOutput(
            project_id=params.project_id,
            total_returned=len(entries),
            entries=entries,
        )

    async def fetch_traces(self, params: FetchTracesToolInput) -> FetchTracesToolOutput:
        query_params: dict[str, Any] = {
            "lookbackMinutes": params.lookback_minutes,
            "limit": params.limit,
        }
        if params.correlation_id:
            query_params["correlationId"] = params.correlation_id
        if params.endpoint_id:
            query_params["endpointId"] = str(params.endpoint_id)

        resp = await self._http.get(
            f"{self._base_url}/api/v1/internal/ai/context/projects/{params.project_id}/traces",
            params=query_params,
            headers=self._internal_headers(params.project_id),
            timeout=params.timeout_seconds,
        )
        resp.raise_for_status()
        data = resp.json().get("data", [])
        spans = [TraceSpan.model_validate(item) for item in data[: params.limit]]
        return FetchTracesToolOutput(
            project_id=params.project_id,
            total_returned=len(spans),
            spans=spans,
        )

    async def fetch_root_cause_report(self, params: RootCauseReportToolInput) -> dict[str, Any]:
        response = await self._http.get(
            f"{self._base_url}/api/v1/internal/ai/context/projects/{params.project_id}/root-cause-reports/{params.report_id}",
            headers=self._internal_headers(params.project_id),
            timeout=params.timeout_seconds,
        )
        response.raise_for_status()
        return response.json().get("data", {})

    async def fetch_assistant_context(
        self,
        project_id: UUID,
        endpoint_id: UUID | None,
        incident_id: UUID | None,
    ) -> dict[str, Any]:
        query: dict[str, str] = {}
        if endpoint_id:
            query["endpointId"] = str(endpoint_id)
        if incident_id:
            query["incidentId"] = str(incident_id)
        response = await self._http.get(
            f"{self._base_url}/api/v1/internal/ai/context/projects/{project_id}/assistant",
            params=query,
            headers=self._internal_headers(project_id),
        )
        response.raise_for_status()
        return response.json().get("data", {})

    async def run_read_only_api_tests(self, params: RunApiTestsToolInput) -> RunApiTestsToolOutput:
        payload = {
            "suiteId": str(params.suite_id) if params.suite_id else None,
            "endpointId": str(params.endpoint_id) if params.endpoint_id else None,
            "readOnlyOnly": True,
            "dryRun": params.dry_run,
            "maxCases": params.max_cases,
        }
        resp = await self._http.post(
            f"{self._base_url}/api/v1/internal/ai/context/projects/{params.project_id}/read-only-tests",
            json=payload,
            headers=self._internal_headers(params.project_id),
            timeout=params.timeout_seconds,
        )
        resp.raise_for_status()
        raw_data = resp.json().get("data", {})
        if isinstance(raw_data, list):
            raw_results = raw_data
            result_counts = {}
        elif isinstance(raw_data, dict):
            raw_results = raw_data.get("results", [])
            result_counts = raw_data
        else:
            raw_results = []
            result_counts = {}
        field_names = {
            "testCaseId": "test_case_id",
            "httpMethod": "http_method",
            "httpStatusCode": "http_status_code",
            "responseTimeMs": "response_time_ms",
            "failureReason": "failure_reason",
        }
        normalized_results = [
            {field_names.get(key, key): value for key, value in item.items()}
            for item in raw_results[: params.max_cases]
        ]
        results = [TestCaseExecutionSummary.model_validate(item) for item in normalized_results]
        passed = sum(1 for r in results if r.status == "PASSED")
        failed = sum(1 for r in results if r.status in {"FAILED", "ERROR"})
        skipped = sum(1 for r in results if r.status == "SKIPPED")
        return RunApiTestsToolOutput(
            project_id=params.project_id,
            suite_id=params.suite_id,
            endpoint_id=params.endpoint_id,
            read_only_enforced=True,
            dry_run=params.dry_run,
            total_executed=int(result_counts.get("totalExecuted", len(results))),
            passed=int(result_counts.get("passed", passed)),
            failed=int(result_counts.get("failed", failed)),
            skipped=int(result_counts.get("skipped", skipped)),
            results=results,
        )

    async def persist_anomaly(self, payload: dict[str, Any]) -> dict[str, Any]:
        project_id = UUID(str(payload["project_id"]))
        response = await self._http.post(
            f"{self._base_url}/api/v1/internal/ai/anomalies",
            json=payload,
            headers=self._internal_headers(project_id),
        )
        response.raise_for_status()
        data = response.json().get("data", {})
        anomaly = data.get("anomaly", data)
        return {**anomaly, "alertPublished": data.get("alertPublished", False)}

    async def fetch_root_cause_context(self, params: RootCauseAnalyzeRequest) -> dict[str, Any]:
        query: dict[str, str] = {
            "lookbackMinutes": str(params.lookback_minutes),
        }
        for key in ("incident_id", "anomaly_id", "endpoint_id", "trace_id"):
            value = getattr(params, key)
            if value is not None:
                query_key = "".join(
                    [key.split("_")[0], *(part.title() for part in key.split("_")[1:])]
                )
                query[query_key] = str(value)
        response = await self._http.get(
            f"{self._base_url}/api/v1/internal/ai/context/projects/{params.project_id}/root-cause",
            params=query,
            headers=self._internal_headers(params.project_id),
        )
        response.raise_for_status()
        return response.json().get("data", {})

    async def persist_root_cause_report(self, payload: dict[str, Any]) -> dict[str, Any]:
        project_id = UUID(str(payload["project_id"]))
        response = await self._http.post(
            f"{self._base_url}/api/v1/internal/ai/root-cause-reports",
            json=payload,
            headers=self._internal_headers(project_id),
        )
        response.raise_for_status()
        data = response.json().get("data", {})
        return data.get("report", data)
