from __future__ import annotations

import asyncio
import unittest
from uuid import uuid4

from fastapi.testclient import TestClient

from app.anomaly_detection import evaluate_anomaly
from app.core.config import Settings
from app.main import create_app
from app.redis_helpers.sliding_window import AsyncSlidingWindowMetrics
from app.schemas.telemetry import SlidingWindowStats
from tests.test_cache_keys_and_redis import FakeAsyncRedis


def stats(
    total: int,
    errors: int,
    p95: float,
    p99: float,
) -> SlidingWindowStats:
    return SlidingWindowStats(
        total_count=total,
        success_count=total - errors,
        error_count=errors,
        error_rate=errors / total if total else 0,
        p95_latency_ms=p95,
        p99_latency_ms=p99,
    )


class AnomalyBackend:
    async def persist_anomaly(self, payload: dict[str, object]) -> dict[str, object]:
        self.payload = payload
        return {"id": str(uuid4()), "alertPublished": True}


class TestAnomalyDetection(unittest.TestCase):
    def test_normal_traffic_does_not_trigger(self) -> None:
        result = evaluate_anomaly(
            current=stats(20, 0, 42, 48),
            baseline=stats(100, 1, 40, 50),
            baseline_latencies=[38, 40, 40, 42, 45, 50],
            current_rpm=4,
            baseline_rpm=2,
        )
        self.assertIsNone(result)

    def test_latency_spike_uses_robust_baseline(self) -> None:
        result = evaluate_anomaly(
            current=stats(10, 0, 1500, 1800),
            baseline=stats(50, 0, 45, 50),
            baseline_latencies=[40, 42, 42, 43, 45, 48, 50],
            current_rpm=2,
            baseline_rpm=1,
        )
        self.assertIsNotNone(result)
        self.assertEqual(result["anomaly_type"], "LATENCY_SPIKE")
        self.assertGreaterEqual(result["z_score"], 3.5)

    def test_p99_tail_latency_spike_is_detected(self) -> None:
        result = evaluate_anomaly(
            current=stats(20, 0, 42, 1200),
            baseline=stats(100, 0, 40, 50),
            baseline_latencies=[38, 40, 40, 42, 45, 50],
            current_rpm=4,
            baseline_rpm=2,
        )
        self.assertIsNotNone(result)
        self.assertEqual(result["anomaly_type"], "LATENCY_SPIKE")

    def test_error_surge_detects_percentage_deviation(self) -> None:
        result = evaluate_anomaly(
            current=stats(10, 6, 40, 45),
            baseline=stats(100, 1, 40, 50),
            baseline_latencies=[38, 40, 40, 42, 45, 50],
            current_rpm=2,
            baseline_rpm=2,
        )
        self.assertIsNotNone(result)
        self.assertEqual(result["anomaly_type"], "ERROR_BURST")

    def test_request_volume_spike_uses_rpm_threshold(self) -> None:
        result = evaluate_anomaly(
            current=stats(150, 0, 40, 50),
            baseline=stats(55, 0, 40, 50),
            baseline_latencies=[38, 40, 40, 42, 45, 50],
            current_rpm=30,
            baseline_rpm=1,
        )
        self.assertIsNotNone(result)
        self.assertEqual(result["anomaly_type"], "RPM_SPIKE")

    def test_telemetry_ingestion_persists_detected_context(self) -> None:
        backend = AnomalyBackend()
        settings = Settings(app_env="test", internal_service_token="test-token")
        app = create_app(settings=settings, backend_provider_override=backend)
        project_id = str(uuid4())
        endpoint_id = str(uuid4())
        now_ms = 1_700_000_000_000
        fake_redis = FakeAsyncRedis()
        metrics = AsyncSlidingWindowMetrics(fake_redis)

        async def seed_traffic() -> None:
            for offset in range(10):
                await metrics.record_sample(
                    endpoint_id, 200, True, 40, timestamp_ms=now_ms - 900_000 + offset * 1000
                )
            for offset in range(4):
                await metrics.record_sample(
                    endpoint_id, 200, True, 40, timestamp_ms=now_ms - 20_000 + offset * 1000
                )

        asyncio.run(seed_traffic())
        with TestClient(app) as client:
            app.state.redis_client = fake_redis
            app.state.sliding_window = metrics

            response = client.post(
                "/internal/v1/ai/telemetry",
                headers={"X-Sentinel-Internal-Token": "test-token"},
                json={
                    "project_id": project_id,
                    "endpoint_id": endpoint_id,
                    "endpoint_name": "GET orders",
                    "endpoint_path": "/orders",
                    "status_code": 200,
                    "latency_ms": 1800,
                    "timestamp_ms": now_ms,
                },
            )

        self.assertEqual(response.status_code, 200)
        body = response.json()["data"]
        self.assertTrue(body["is_anomalous"])
        self.assertTrue(body["alert_published"])
        snapshot = backend.payload["metrics_snapshot"]
        self.assertEqual(snapshot["endpoint_path"], "/orders")
        self.assertEqual(len(snapshot["recent_error_samples"]), 0)


if __name__ == "__main__":
    unittest.main()
