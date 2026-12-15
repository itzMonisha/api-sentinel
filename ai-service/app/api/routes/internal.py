from __future__ import annotations

import hmac
import logging
import time
import redis.exceptions
import httpx
from uuid import UUID
from fastapi import APIRouter, Depends, Header, HTTPException, Request, status

from app.anomaly_detection import (
    BASELINE_SECONDS,
    WINDOW_SECONDS,
    build_anomaly_context,
    evaluate_anomaly,
)
from app.core.context import get_correlation_id, get_request_id
from app.mcp.tools import McpToolTimeoutError, McpToolValidationError
from app.root_cause_analysis import analyze_root_cause, retrieve_relevant_documents
from app.redis_helpers.cache_keys import CacheKeyHasher
from app.schemas.anomaly import (
    AnomalyAnalyzeRequest,
    AnomalyAnalyzeResponse,
    TelemetryIngestRequest,
    TelemetryIngestResponse,
)
from app.assistant.chat_service import AssistantServiceError
from app.schemas.assistant import AssistantChatRequest, AssistantChatResponse, AssistantSessionResponse
from app.schemas.common import ApiEnvelope
from app.schemas.rca import RootCauseAnalyzeRequest
from app.schemas.mcp import RunApiTestsToolInput
from app.schemas.testgen import GeneratedTestSuiteSchema, TestGenerationRequest
from app.test_case_generator import generate_test_suite

router = APIRouter(prefix="/internal/v1/ai", tags=["internal-ai"])
logger = logging.getLogger("api_sentinel.rca")


def verify_internal_token(
    request: Request,
    x_sentinel_internal_token: str | None = Header(default=None),
) -> None:
    expected = request.app.state.settings.internal_service_token
    if not x_sentinel_internal_token or not hmac.compare_digest(x_sentinel_internal_token, expected):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing internal service token",
        )


@router.post(
    "/anomalies/score",
    response_model=ApiEnvelope[AnomalyAnalyzeResponse],
    dependencies=[Depends(verify_internal_token)],
)
async def score_anomaly_baseline(payload: AnomalyAnalyzeRequest) -> ApiEnvelope[AnomalyAnalyzeResponse]:
    """Foundational statistical baseline scorer (MAD/Z-score) ready for Phase 2 ML hybrid model."""
    samples = payload.recent_latencies_ms
    if len(samples) >= 5:
        sorted_vals = sorted(samples)
        median = sorted_vals[len(sorted_vals) // 2]
        deviations = sorted(abs(v - median) for v in sorted_vals)
        mad = max(1.0, float(deviations[len(deviations) // 2]))
        z_score = round(abs(payload.observed_latency_ms - median) / (1.4826 * mad), 3)
    else:
        z_score = 0.0

    is_anomalous = (not payload.probe_success) or z_score >= 3.5
    score = min(1.0, round(z_score / 6.0, 3)) if payload.probe_success else 0.95
    explanation = (
        f"Probe failed with status {payload.observed_status_code}"
        if not payload.probe_success
        else f"Observed latency {payload.observed_latency_ms}ms (robust Z-score={z_score})"
    )

    return ApiEnvelope(
        success=True,
        data=AnomalyAnalyzeResponse(
            is_anomalous=is_anomalous,
            anomaly_score=score,
            z_score=z_score,
            anomaly=None,
            explanation=explanation,
        ),
        correlation_id=get_correlation_id(),
        request_id=get_request_id(),
    )


@router.post(
    "/telemetry",
    response_model=ApiEnvelope[TelemetryIngestResponse],
    dependencies=[Depends(verify_internal_token)],
)
async def ingest_telemetry(payload: TelemetryIngestRequest, request: Request) -> ApiEnvelope[TelemetryIngestResponse]:
    """Record a request sample, compare rolling windows, and persist triggered anomalies."""
    now_ms = payload.timestamp_ms or time.time_ns() // 1_000_000
    success = 200 <= payload.status_code < 400
    metrics = request.app.state.sliding_window
    await metrics.record_sample(
        str(payload.endpoint_id),
        payload.status_code,
        success,
        payload.latency_ms,
        timestamp_ms=now_ms,
    )

    current_start_ms = now_ms - WINDOW_SECONDS * 1000
    baseline_start_ms = now_ms - BASELINE_SECONDS * 1000
    current = await metrics.get_window_stats_between(
        str(payload.endpoint_id),
        current_start_ms,
        now_ms,
    )
    baseline = await metrics.get_window_stats_between(
        str(payload.endpoint_id),
        baseline_start_ms,
        current_start_ms - 1,
    )
    baseline_latencies = await metrics.get_window_latencies(
        str(payload.endpoint_id),
        baseline_start_ms,
        current_start_ms - 1,
    )
    current_rpm = current.total_count * 60 / WINDOW_SECONDS
    baseline_window_seconds = BASELINE_SECONDS - WINDOW_SECONDS
    baseline_rpm = baseline.total_count * 60 / baseline_window_seconds
    detected = evaluate_anomaly(
        current=current,
        baseline=baseline,
        baseline_latencies=baseline_latencies,
        current_rpm=current_rpm,
        baseline_rpm=baseline_rpm,
    )

    if detected is None:
        result = TelemetryIngestResponse(
            accepted=True,
            is_anomalous=False,
            window_stats=current,
        )
    else:
        context = build_anomaly_context(
            endpoint_name=payload.endpoint_name,
            endpoint_path=payload.endpoint_path,
            detected=detected,
            current=current,
            baseline=baseline,
            current_rpm=current_rpm,
            baseline_rpm=baseline_rpm,
            recent_error_samples=await metrics.get_recent_error_samples(
                str(payload.endpoint_id),
                current_start_ms,
                now_ms,
            ),
            timestamp_ms=now_ms,
        )
        context.update({
            "project_id": str(payload.project_id),
            "endpoint_id": str(payload.endpoint_id),
        })
        saved = await request.app.state.backend_provider.persist_anomaly(context)
        result = TelemetryIngestResponse(
            accepted=True,
            is_anomalous=True,
            anomaly_type=detected["anomaly_type"],
            anomaly_score=detected["anomaly_score"],
            anomaly_id=saved.get("id"),
            alert_published=bool(saved.get("alertPublished", False)),
            explanation=detected["explanation"],
            window_stats=current,
        )

    return ApiEnvelope(
        success=True,
        data=result,
        correlation_id=get_correlation_id(),
        request_id=get_request_id(),
    )


@router.post(
    "/root-cause/analyze",
    response_model=ApiEnvelope[dict],
    dependencies=[Depends(verify_internal_token)],
)
async def analyze_root_cause_endpoint(
    payload: RootCauseAnalyzeRequest,
    request: Request,
) -> ApiEnvelope[dict]:
    """Correlate available evidence, retrieve filtered operational memory, and persist the report."""
    backend = request.app.state.backend_provider
    try:
        context = await backend.fetch_root_cause_context(payload)
    except httpx.RequestError as exc:
        logger.warning("Root-cause context lookup unavailable: %s", exc)
        context = {"context_errors": ["Correlated context service unavailable"]}
    except httpx.HTTPStatusError as exc:
        if exc.response.status_code < 500:
            raise
        logger.warning("Root-cause context service failed: %s", exc)
        context = {"context_errors": ["Correlated context service unavailable"]}

    documents = retrieve_relevant_documents(
        query=" ".join(filter(None, [
            payload.failure_summary,
            str(context.get("incident", "")),
            str(context.get("anomaly", "")),
            str(context.get("logs", "")),
            str(context.get("spans", "")),
        ])),
        project_id=payload.project_id,
        endpoint_id=payload.endpoint_id,
        past_incidents=list(context.get("past_incidents") or []),
    )
    analysis = analyze_root_cause(
        request=payload.model_dump(mode="json"),
        context=context,
        retrieved_documents=documents,
    )
    report_payload = {
        "project_id": str(payload.project_id),
        "incident_id": str(payload.incident_id) if payload.incident_id else None,
        "endpoint_id": str(payload.endpoint_id) if payload.endpoint_id else None,
        "anomaly_id": str(payload.anomaly_id) if payload.anomaly_id else None,
        "trace_id": payload.trace_id,
        "probable_root_cause": analysis["probable_root_cause"],
        "summary": analysis["summary"],
        "contributing_factors": analysis["contributing_factors"],
        "evidence_citations": analysis["evidence_citations"],
        "recommended_remediations": analysis["recommended_remediations"],
        "similar_incident_ids": [
            str(document["id"])
            for document in documents
            if (document.get("metadata") or {}).get("source_type") == "PAST_FIX"
        ][:10],
        "analysis_context": {
            "data_completeness": analysis["data_completeness"],
            "retrieved_documents": analysis["retrieved_documents"],
            "candidates": analysis["candidates"],
        },
        "confidence_score": analysis["confidence_score"],
        "model_used": analysis["model_used"],
        "data_completeness": analysis["data_completeness"],
        "retrieved_documents": analysis["retrieved_documents"],
        "candidates": analysis["candidates"],
    }
    persisted = await backend.persist_root_cause_report(report_payload)
    result = {**analysis, "report": persisted}
    return ApiEnvelope(
        success=True,
        data=result,
        correlation_id=get_correlation_id(),
        request_id=get_request_id(),
    )


@router.post(
    "/test-cases/generate",
    response_model=ApiEnvelope[GeneratedTestSuiteSchema],
    dependencies=[Depends(verify_internal_token)],
)
async def generate_test_cases(payload: TestGenerationRequest) -> ApiEnvelope[GeneratedTestSuiteSchema]:
    try:
        suite = generate_test_suite(payload)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc
    return ApiEnvelope(
        success=True,
        data=suite,
        correlation_id=get_correlation_id(),
        request_id=get_request_id(),
    )


@router.post(
    "/test-cases/run-via-mcp",
    response_model=ApiEnvelope[dict],
    dependencies=[Depends(verify_internal_token)],
)
async def run_generated_tests_via_mcp(
    payload: RunApiTestsToolInput,
    request: Request,
) -> ApiEnvelope[dict]:
    if payload.suite_id is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="suite_id is required to run a generated suite",
        )
    try:
        result = await request.app.state.mcp_executor.execute(
            "run_api_tests",
            payload.model_dump(mode="json", exclude_none=True),
        )
    except McpToolValidationError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc
    except McpToolTimeoutError as exc:
        raise HTTPException(status_code=status.HTTP_504_GATEWAY_TIMEOUT, detail=str(exc)) from exc
    return ApiEnvelope(
        success=True,
        data=result,
        correlation_id=get_correlation_id(),
        request_id=get_request_id(),
    )


@router.post(
    "/assistant/chat",
    response_model=ApiEnvelope[AssistantChatResponse],
    dependencies=[Depends(verify_internal_token)],
)
async def chat_with_developer_assistant(
    payload: AssistantChatRequest,
    request: Request,
) -> ApiEnvelope[AssistantChatResponse]:
    try:
        result = await request.app.state.assistant_service.chat(payload)
    except (AssistantServiceError, httpx.HTTPError, redis.exceptions.RedisError) as exc:
        logger.warning("Developer assistant request unavailable: %s", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc) if isinstance(exc, AssistantServiceError) else "Developer assistant dependency unavailable",
        ) from exc
    return ApiEnvelope(
        success=True,
        data=result,
        correlation_id=get_correlation_id(),
        request_id=get_request_id(),
    )


@router.get(
    "/assistant/sessions/{session_id}",
    response_model=ApiEnvelope[AssistantSessionResponse],
    dependencies=[Depends(verify_internal_token)],
)
async def get_developer_assistant_session(
    session_id: UUID,
    project_id: UUID,
    user_id: UUID,
    request: Request,
) -> ApiEnvelope[AssistantSessionResponse]:
    try:
        result = await request.app.state.assistant_service.get_session(
            project_id=project_id,
            user_id=user_id,
            session_id=session_id,
        )
    except (AssistantServiceError, redis.exceptions.RedisError) as exc:
        logger.warning("Developer assistant session unavailable: %s", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Developer assistant session is unavailable",
        ) from exc
    return ApiEnvelope(
        success=True,
        data=result,
        correlation_id=get_correlation_id(),
        request_id=get_request_id(),
    )


@router.get("/cache/key-preview", dependencies=[Depends(verify_internal_token)])
async def preview_cache_key(namespace: str, scope: str, param: str = "") -> ApiEnvelope[dict[str, str]]:
    key = CacheKeyHasher.build_key(namespace, scope, {"param": param})
    return ApiEnvelope(
        success=True,
        data={"cache_key": key},
        correlation_id=get_correlation_id(),
        request_id=get_request_id(),
    )
