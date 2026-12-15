from __future__ import annotations

import unittest
from datetime import datetime, timezone
from uuid import uuid4

from pydantic import ValidationError

from app.schemas.anomaly import AnomalyAnalyzeRequest
from app.schemas.common import Severity
from app.schemas.mcp import (
    FetchTracesToolInput,
    HealthCheckToolInput,
    QueryLogsToolInput,
    RunApiTestsToolInput,
)
from app.schemas.rca import EvidenceCitation, RootCauseReportSchema
from app.schemas.telemetry import BucketGranularity, TelemetryRollupSchema
from app.schemas.testgen import (
    AssertionSpec,
    AssertionTypeEnum,
    GeneratedTestCaseSpec,
    TestCategoryEnum as GeneratedTestCategoryEnum,
)


class TestSchemasValidation(unittest.TestCase):
    def test_anomaly_analyze_request_rejects_extra_fields_and_negative_latency(self) -> None:
        with self.assertRaises(ValidationError):
            AnomalyAnalyzeRequest.model_validate(
                {
                    "project_id": str(uuid4()),
                    "endpoint_id": str(uuid4()),
                    "observed_latency_ms": 120,
                    "observed_status_code": 200,
                    "probe_success": True,
                    "unexpected_field": "malicious",
                }
            )

        with self.assertRaises(ValidationError):
            AnomalyAnalyzeRequest(
                project_id=uuid4(),
                endpoint_id=uuid4(),
                observed_latency_ms=-5,
                observed_status_code=200,
                probe_success=True,
            )

    def test_health_check_tool_blocks_ssrf_and_requires_target(self) -> None:
        # Missing both endpoint_id and target_url
        with self.assertRaises(ValidationError):
            HealthCheckToolInput(project_id=uuid4())

        # SSRF targets blocked
        for blocked in [
            "http://127.0.0.1:8080/actuator/health",
            "http://169.254.169.254/latest/meta-data/",
            "http://10.0.0.5/internal",
            "http://localhost:3306/",
            "ftp://example.com/resource",
        ]:
            with self.subTest(url=blocked):
                with self.assertRaises(ValidationError):
                    HealthCheckToolInput(project_id=uuid4(), target_url=blocked)

        # Public HTTPS endpoint accepted
        valid = HealthCheckToolInput(
            project_id=uuid4(),
            target_url="https://api.example.com/v1/health",
            timeout_seconds=2.5,
        )
        self.assertEqual(valid.target_url, "https://api.example.com/v1/health")

    def test_query_logs_and_fetch_traces_bounds(self) -> None:
        with self.assertRaises(ValidationError):
            QueryLogsToolInput(project_id=uuid4(), search="bad; DROP TABLE users;--")

        with self.assertRaises(ValidationError):
            QueryLogsToolInput(project_id=uuid4(), limit=500)

        with self.assertRaises(ValidationError):
            FetchTracesToolInput(project_id=uuid4(), correlation_id="bad id with spaces!")

        valid_trace = FetchTracesToolInput(project_id=uuid4(), correlation_id="corr-abc_123", limit=10)
        self.assertEqual(valid_trace.correlation_id, "corr-abc_123")

    def test_run_api_tests_enforces_read_only_and_bounds(self) -> None:
        with self.assertRaises(ValidationError):
            RunApiTestsToolInput.model_validate(
                {
                    "project_id": str(uuid4()),
                    "endpoint_id": str(uuid4()),
                    "read_only_only": False,
                }
            )

        with self.assertRaises(ValidationError):
            RunApiTestsToolInput(project_id=uuid4(), endpoint_id=uuid4(), timeout_seconds=60.0)

    def test_domain_models_serialize_cleanly(self) -> None:
        rollup = TelemetryRollupSchema(
            id=uuid4(),
            project_id=uuid4(),
            endpoint_id=uuid4(),
            bucket_granularity=BucketGranularity.FIVE_MINUTES,
            bucket_timestamp=datetime.now(timezone.utc),
            total_requests=100,
            success_count=99,
            error_count=1,
            avg_latency_ms=42.5,
            p95_latency_ms=89.0,
            uptime_pct=99.0,
        )
        self.assertEqual(rollup.bucket_granularity, BucketGranularity.FIVE_MINUTES)

        report = RootCauseReportSchema(
            project_id=uuid4(),
            incident_id=uuid4(),
            probable_root_cause="Upstream DB pool saturation",
            summary="Latency spiked 6x before 503 responses",
            evidence_citations=[
                EvidenceCitation(source_type="HEALTH_RECORD", record_id="rec-1", summary="503 after 3000ms")
            ],
            confidence_score=0.87,
        )
        self.assertAlmostEqual(report.confidence_score, 0.87)

        case = GeneratedTestCaseSpec(
            name="Verify 200 OK",
            category=GeneratedTestCategoryEnum.POSITIVE,
            http_method="GET",
            target_path="/v1/orders",
            assertions=[AssertionSpec(type=AssertionTypeEnum.STATUS_CODE_EQUALS, expected="200")],
        )
        self.assertEqual(case.assertions[0].type, AssertionTypeEnum.STATUS_CODE_EQUALS)
        self.assertEqual(Severity.CRITICAL.value, "CRITICAL")


if __name__ == "__main__":
    unittest.main()
