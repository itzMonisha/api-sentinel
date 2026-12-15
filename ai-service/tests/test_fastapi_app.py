from __future__ import annotations

import json
import logging
import unittest
from uuid import uuid4

import httpx
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.core.logging import StructuredJsonFormatter
from app.main import create_app
from app.schemas.rca import RootCauseAnalyzeRequest
from tests.test_mcp_tools import StubSentinelBackend


class RootCauseBackend:
    def __init__(self, unavailable: bool = False) -> None:
        self.unavailable = unavailable
        self.persisted: dict[str, object] | None = None

    async def fetch_root_cause_context(self, params: RootCauseAnalyzeRequest) -> dict[str, object]:
        if self.unavailable:
            raise httpx.ConnectError("context service unavailable")
        return {
            "logs": [{"id": "log-1", "trace_id": params.trace_id, "message": "upstream timeout"}],
            "spans": [],
            "past_incidents": [],
        }

    async def persist_root_cause_report(self, payload: dict[str, object]) -> dict[str, object]:
        self.persisted = payload
        return {"id": "report-1", "status": "COMPLETED"}


class TestFastApiServiceSkeleton(unittest.TestCase):
    def setUp(self) -> None:
        self.settings = Settings(
            app_env="test",
            internal_service_token="test-internal-secret",
            redis_url="redis://localhost:6379/0",
        )
        self.app = create_app(settings=self.settings, backend_provider_override=StubSentinelBackend())

    def test_healthz_and_correlation_request_ids(self) -> None:
        with TestClient(self.app) as client:
            # Auto-generated correlation & request IDs
            resp1 = client.get("/healthz")
            self.assertEqual(resp1.status_code, 200)
            body1 = resp1.json()
            self.assertEqual(body1["status"], "UP")
            self.assertIn("X-Correlation-ID", resp1.headers)
            self.assertIn("X-Request-ID", resp1.headers)
            self.assertEqual(body1["correlation_id"], resp1.headers["X-Correlation-ID"])

            # Propagated client correlation & request IDs
            resp2 = client.get(
                "/healthz",
                headers={"X-Correlation-ID": "corr-edge-777", "X-Request-ID": "req-edge-888"},
            )
            self.assertEqual(resp2.status_code, 200)
            self.assertEqual(resp2.headers["X-Correlation-ID"], "corr-edge-777")
            self.assertEqual(resp2.headers["X-Request-ID"], "req-edge-888")
            self.assertEqual(resp2.json()["correlation_id"], "corr-edge-777")

    def test_mcp_http_endpoints_and_internal_auth(self) -> None:
        with TestClient(self.app) as client:
            tools_resp = client.get("/mcp/tools")
            self.assertEqual(tools_resp.status_code, 200)
            self.assertEqual(len(tools_resp.json()["tools"]), 5)

            rpc_resp = client.post(
                "/mcp",
                json={
                    "jsonrpc": "2.0",
                    "id": "req-1",
                    "method": "tools/call",
                    "params": {
                        "name": "query_logs",
                        "arguments": {"project_id": str(uuid4()), "level": "WARN"},
                    },
                },
            )
            self.assertEqual(rpc_resp.status_code, 200)
            self.assertIsNone(rpc_resp.json()["error"])

            # Internal route rejects missing token
            unauth = client.post(
                "/internal/v1/ai/anomalies/score",
                json={
                    "project_id": str(uuid4()),
                    "endpoint_id": str(uuid4()),
                    "observed_latency_ms": 950,
                    "observed_status_code": 200,
                    "probe_success": True,
                    "recent_latencies_ms": [20, 22, 19, 21, 23, 20],
                },
            )
            self.assertEqual(unauth.status_code, 401)

            unauth_chat = client.post(
                "/internal/v1/ai/assistant/chat",
                json={
                    "project_id": str(uuid4()),
                    "user_id": str(uuid4()),
                    "message": "Summarize this project",
                },
            )
            self.assertEqual(unauth_chat.status_code, 401)

            # Internal route accepts valid token and detects spike
            auth_resp = client.post(
                "/internal/v1/ai/anomalies/score",
                headers={"X-Sentinel-Internal-Token": "test-internal-secret"},
                json={
                    "project_id": str(uuid4()),
                    "endpoint_id": str(uuid4()),
                    "observed_latency_ms": 950,
                    "observed_status_code": 200,
                    "probe_success": True,
                    "recent_latencies_ms": [20, 22, 19, 21, 23, 20],
                },
            )
            self.assertEqual(auth_resp.status_code, 200)
            self.assertTrue(auth_resp.json()["data"]["is_anomalous"])

    def test_test_case_generation_route_is_token_protected_and_returns_categories(self) -> None:
        payload = {
            "project_id": str(uuid4()),
            "endpoint_id": str(uuid4()),
            "endpoint_name": "List orders",
            "http_method": "GET",
            "target_path": "/v1/orders",
            "response_schema": '{"type":"object","properties":{"items":{"type":"array"}}}',
        }
        with TestClient(self.app) as client:
            unauthorized = client.post("/internal/v1/ai/test-cases/generate", json=payload)
            self.assertEqual(unauthorized.status_code, 401)

            response = client.post(
                "/internal/v1/ai/test-cases/generate",
                headers={"X-Sentinel-Internal-Token": "test-internal-secret"},
                json=payload,
            )

        self.assertEqual(response.status_code, 200)
        generated = response.json()["data"]
        self.assertEqual(
            {case["category"] for case in generated["test_cases"]},
            {"POSITIVE", "NEGATIVE", "AUTH", "BOUNDARY", "CONTRACT"},
        )
        self.assertTrue(next(
            case for case in generated["test_cases"] if case["name"] == "GET valid request"
        )["safe_to_execute"])

    def test_test_case_run_route_invokes_read_only_mcp_executor(self) -> None:
        with TestClient(self.app) as client:
            response = client.post(
                "/internal/v1/ai/test-cases/run-via-mcp",
                headers={"X-Sentinel-Internal-Token": "test-internal-secret"},
                json={
                    "project_id": str(uuid4()),
                    "suite_id": str(uuid4()),
                    "read_only_only": True,
                    "max_cases": 3,
                    "timeout_seconds": 5,
                },
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["data"]["results"][0]["status"], "PASSED")

    def test_structured_json_formatter_redacts_secrets(self) -> None:
        formatter = StructuredJsonFormatter(service_name="api-sentinel-ai", env="test")
        record = logging.LogRecord(
            name="test.logger",
            level=logging.INFO,
            pathname=__file__,
            lineno=10,
            msg="Auth header Bearer super.secret.jwt token=mysecret123",
            args=(),
            exc_info=None,
        )
        formatted = json.loads(formatter.format(record))
        self.assertNotIn("super.secret.jwt", formatted["message"])
        self.assertNotIn("mysecret123", formatted["message"])
        self.assertIn("Bearer [REDACTED]", formatted["message"])

    def test_root_cause_route_correlates_context_and_persists_report(self) -> None:
        backend = RootCauseBackend()
        app = create_app(settings=self.settings, backend_provider_override=backend)
        project_id = uuid4()
        with TestClient(app) as client:
            response = client.post(
                "/internal/v1/ai/root-cause/analyze",
                headers={"X-Sentinel-Internal-Token": "test-internal-secret"},
                json={
                    "project_id": str(project_id),
                    "trace_id": "trace-123",
                    "failure_summary": "request failed",
                },
            )

        self.assertEqual(response.status_code, 200)
        result = response.json()["data"]
        self.assertEqual(result["probable_root_cause"], "Upstream dependency timeout")
        self.assertEqual(result["report"]["id"], "report-1")
        self.assertIsNotNone(backend.persisted)
        self.assertEqual(backend.persisted["trace_id"], "trace-123")

    def test_root_cause_route_returns_fallback_when_context_service_is_unavailable(self) -> None:
        backend = RootCauseBackend(unavailable=True)
        app = create_app(settings=self.settings, backend_provider_override=backend)
        with TestClient(app) as client:
            response = client.post(
                "/internal/v1/ai/root-cause/analyze",
                headers={"X-Sentinel-Internal-Token": "test-internal-secret"},
                json={"project_id": str(uuid4()), "trace_id": "trace-unavailable"},
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.json()["data"]["probable_root_cause"],
            "Insufficient correlated evidence",
        )
        self.assertIsNotNone(backend.persisted)


if __name__ == "__main__":
    unittest.main()
