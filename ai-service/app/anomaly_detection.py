from __future__ import annotations

import statistics
from datetime import datetime, timezone
from typing import Any

from app.schemas.telemetry import SlidingWindowStats


WINDOW_SECONDS = 300
BASELINE_SECONDS = 3600
MIN_BASELINE_SAMPLES = 5
MIN_WINDOW_SAMPLES = 5


def _robust_z_score(value: float, samples: list[int]) -> float:
    if len(samples) < MIN_BASELINE_SAMPLES:
        return 0.0
    median = statistics.median(samples)
    mad = statistics.median(abs(sample - median) for sample in samples)
    if mad == 0:
        return 0.0 if value <= median else (value - median) / max(1.0, median * 0.01)
    return abs(value - median) / (1.4826 * mad)


def evaluate_anomaly(
    *,
    current: SlidingWindowStats,
    baseline: SlidingWindowStats,
    baseline_latencies: list[int],
    current_rpm: float,
    baseline_rpm: float,
) -> dict[str, Any] | None:
    """Evaluate the current five-minute window against the preceding baseline."""
    if current.total_count < MIN_WINDOW_SAMPLES:
        return None

    candidates: list[tuple[int, str, float, str]] = []

    z_score = max(
        _robust_z_score(current.p95_latency_ms, baseline_latencies),
        _robust_z_score(current.p99_latency_ms, baseline_latencies),
    )
    p95_threshold = max(baseline.p95_latency_ms * 1.5, baseline.p95_latency_ms + 100)
    p99_threshold = max(baseline.p99_latency_ms * 1.5, baseline.p99_latency_ms + 100)
    if (
        baseline.total_count >= MIN_BASELINE_SAMPLES
        and (current.p95_latency_ms > p95_threshold or current.p99_latency_ms > p99_threshold)
        and (
            z_score >= 3.5
            or current.p95_latency_ms >= max(baseline.p99_latency_ms * 1.25, 1000)
            or current.p99_latency_ms >= p99_threshold
        )
    ):
        score = min(1.0, max(0.55, z_score / 8.0))
        candidates.append((
            2 if score >= 0.9 else 1,
            "LATENCY_SPIKE",
            score,
            f"p95 latency rose to {current.p95_latency_ms:.0f} ms from a {baseline.p95_latency_ms:.0f} ms baseline (robust z-score {z_score:.1f}).",
        ))

    error_delta = current.error_rate - baseline.error_rate
    if (
        baseline.total_count >= MIN_BASELINE_SAMPLES
        and current.error_count >= 2
        and current.error_rate >= 0.25
        and error_delta >= max(0.2, baseline.error_rate)
    ):
        score = min(1.0, 0.55 + error_delta)
        candidates.append((
            3 if current.error_rate >= 0.75 else 2 if current.error_rate >= 0.5 else 1,
            "ERROR_BURST",
            score,
            f"Error rate rose to {current.error_rate * 100:.1f}% from a {baseline.error_rate * 100:.1f}% baseline.",
        ))

    if (
        baseline.total_count >= MIN_BASELINE_SAMPLES
        and current_rpm >= 20
        and current_rpm > max(baseline_rpm * 3, baseline_rpm + 10)
    ):
        score = min(1.0, current_rpm / max(1.0, baseline_rpm * 6))
        candidates.append((
            1,
            "RPM_SPIKE",
            max(0.55, score),
            f"Request volume rose to {current_rpm:.1f} RPM from a {baseline_rpm:.1f} RPM baseline.",
        ))

    if not candidates:
        return None

    priority, anomaly_type, score, explanation = max(candidates, key=lambda candidate: candidate[0])
    severity = "CRITICAL" if priority >= 3 or score >= 0.9 else "HIGH" if priority >= 2 or score >= 0.75 else "MEDIUM"
    return {
        "anomaly_type": anomaly_type,
        "severity": severity,
        "anomaly_score": round(score, 3),
        "z_score": round(z_score, 3),
        "explanation": explanation,
    }


def build_anomaly_context(
    *,
    endpoint_name: str,
    endpoint_path: str,
    detected: dict[str, Any],
    current: SlidingWindowStats,
    baseline: SlidingWindowStats,
    current_rpm: float,
    baseline_rpm: float,
    recent_error_samples: list[dict[str, int]],
    timestamp_ms: int,
) -> dict[str, Any]:
    current_metrics = {
        "window_seconds": WINDOW_SECONDS,
        "total_requests": current.total_count,
        "p95_latency_ms": current.p95_latency_ms,
        "p99_latency_ms": current.p99_latency_ms,
        "error_rate_pct": round(current.error_rate * 100, 2),
        "rpm": round(current_rpm, 2),
    }
    return {
        "anomaly_type": detected["anomaly_type"],
        "severity": detected["severity"],
        "anomaly_score": detected["anomaly_score"],
        "baseline_p95_ms": round(baseline.p95_latency_ms),
        "observed_latency_ms": round(current.p95_latency_ms),
        "baseline_error_rate": round(baseline.error_rate, 4),
        "observed_error_rate": round(current.error_rate, 4),
        "detection_source": "STATISTICAL_HYBRID",
        "summary": f"{endpoint_name} ({endpoint_path}): {detected['explanation']}",
        "detected_at": datetime.fromtimestamp(timestamp_ms / 1000, timezone.utc).isoformat(),
        "metrics_snapshot": {
            "endpoint_name": endpoint_name,
            "endpoint_path": endpoint_path,
            "window_metrics": current_metrics,
            "baseline_metrics": {
                "window_seconds": BASELINE_SECONDS - WINDOW_SECONDS,
                "total_requests": baseline.total_count,
                "p95_latency_ms": baseline.p95_latency_ms,
                "p99_latency_ms": baseline.p99_latency_ms,
                "error_rate_pct": round(baseline.error_rate * 100, 2),
                "rpm": round(baseline_rpm, 2),
            },
            "recent_error_samples": recent_error_samples,
            "trend": [{
                "timestamp_ms": timestamp_ms,
                "p95_latency_ms": round(current.p95_latency_ms),
                "error_rate_pct": round(current.error_rate * 100, 2),
                "rpm": round(current_rpm, 2),
            }],
        },
    }



