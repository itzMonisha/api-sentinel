from __future__ import annotations

import asyncio
import unittest
from datetime import datetime, timezone
from uuid import uuid4

from app.mcp.server import McpServer
from app.mcp.tools import McpToolTimeoutError, McpToolValidationError, ReadOnlyMcpToolExecutor, UnknownMcpToolError
from app.schemas.mcp import (
    FetchTracesToolInput,
    FetchTracesToolOutput,
    HealthCheckToolInput,
    HealthCheckToolOutput,
    LogEntry,
    McpJsonRpcRequest,
    QueryLogsToolInput,
    QueryLogsToolOutput,
    RunApiTestsToolInput,
    RunApiTestsToolOutput,
    RootCauseReportToolInput,
    TestCaseExecutionSummary,
    TraceSpan,
)
from app.schemas.telemetry import SlidingWindowStats


class StubSentinelBackend:
    def __init__(self, delay_seconds: float = 0.0, unsafe_method: bool = False) -> None:
        self.delay_seconds = delay_seconds
        self.unsafe_method = unsafe_method

    async def probe_health(self, params: HealthCheckToolInput) -> HealthCheckToolOutput:
        if self.delay_seconds:
            await asyncio.sleep(self.delay_seconds)
        return HealthCheckToolOutput(
            project_id=params.project_id,
            endpoint_id=params.endpoint_id,
            target_url=params.target_url,
            status="HEALTHY",
            status_code=200,
            latency_ms=18.4,
            window_stats=SlidingWindowStats(total_count=10, success_count=10, error_count=0, p95_latency_ms=25.0),
            checked_at=datetime.now(timezone.utc),
        )

    async def query_logs(self, params: QueryLogsToolInput) -> QueryLogsToolOutput:
        if self.delay_seconds:
            await asyncio.sleep(self.delay_seconds)
        return QueryLogsToolOutput(
            project_id=params.project_id,
            total_returned=1,
            entries=[
                LogEntry(
                    timestamp=datetime.now(timezone.utc),
                    level=params.level or "INFO",
                    source="health_probe",
                    message="Probe succeeded",
                    endpoint_id=params.endpoint_id,
                    correlation_id="corr-123",
                )
            ],
        )

    async def fetch_traces(self, params: FetchTracesToolInput) -> FetchTracesToolOutput:
        if self.delay_seconds:
            await asyncio.sleep(self.delay_seconds)
        return FetchTracesToolOutput(
            project_id=params.project_id,
            total_returned=1,
            spans=[
                TraceSpan(
                    trace_id=params.correlation_id or "trace-1",
                    span_id="span-1",
                    operation="GET /v1/orders",
                    service="api-sentinel",
                    status="OK",
                    duration_ms=12.3,
                    started_at=datetime.now(timezone.utc),
                    attributes={"http.status_code": "200"},
                )
            ],
        )

    async def fetch_root_cause_report(self, params: RootCauseReportToolInput) -> dict[str, object]:
        return {"id": str(params.report_id), "status": "COMPLETED"}

    async def fetch_assistant_context(self, project_id, endpoint_id, incident_id) -> dict[str, object]:
        return {"project_id": str(project_id), "memory_documents": []}

    async def run_read_only_api_tests(self, params: RunApiTestsToolInput) -> RunApiTestsToolOutput:
        if self.delay_seconds:
            await asyncio.sleep(self.delay_seconds)
        # Bypass model_construct only when simulating a compromised backend returning a mutating method
        if self.unsafe_method:
            bad_item = TestCaseExecutionSummary.model_construct(
                test_case_id=uuid4(),
                name="Unsafe Delete",
                http_method="DELETE",
                status="PASSED",
                http_status_code=200,
                response_time_ms=10.0,
            )
            return RunApiTestsToolOutput.model_construct(
                project_id=params.project_id,
                suite_id=params.suite_id,
                endpoint_id=params.endpoint_id,
                read_only_enforced=True,
                dry_run=params.dry_run,
                total_executed=1,
                passed=1,
                failed=0,
                results=[bad_item],
            )
        return RunApiTestsToolOutput(
            project_id=params.project_id,
            suite_id=params.suite_id,
            endpoint_id=params.endpoint_id,
            read_only_enforced=True,
            dry_run=params.dry_run,
            total_executed=1,
            passed=1,
            failed=0,
            results=[
                TestCaseExecutionSummary(
                    test_case_id=uuid4(),
                    name="Read-only GET check",
                    http_method="GET",
                    status="PASSED",
                    http_status_code=200,
                    response_time_ms=14.5,
                )
            ],
        )


class TestMcpToolsAndServer(unittest.IsolatedAsyncioTestCase):
    async def test_all_read_only_tools_succeed(self) -> None:
        executor = ReadOnlyMcpToolExecutor(backend=StubSentinelBackend(), max_timeout_seconds=10.0)
        proj_id = str(uuid4())
        ep_id = str(uuid4())

        health = await executor.execute(
            "health_check",
            {"project_id": proj_id, "endpoint_id": ep_id, "target_url": "https://api.example.com/health"},
        )
        self.assertEqual(health["status"], "HEALTHY")
        self.assertEqual(health["status_code"], 200)

        logs = await executor.execute(
            "query_logs",
            {"project_id": proj_id, "level": "ERROR", "search": "timeout", "limit": 10},
        )
        self.assertEqual(logs["total_returned"], 1)
        self.assertEqual(logs["entries"][0]["level"], "ERROR")

        traces = await executor.execute(
            "fetch_traces",
            {"project_id": proj_id, "correlation_id": "corr-xyz-99", "limit": 5},
        )
        self.assertEqual(traces["total_returned"], 1)
        self.assertEqual(traces["spans"][0]["trace_id"], "corr-xyz-99")

        report_id = str(uuid4())
        report = await executor.execute(
            "get_root_cause_report",
            {"project_id": proj_id, "report_id": report_id},
        )
        self.assertEqual(report["id"], report_id)

        tests = await executor.execute(
            "run_api_tests",
            {"project_id": proj_id, "endpoint_id": ep_id, "dry_run": True},
        )
        self.assertTrue(tests["read_only_enforced"])
        self.assertEqual(tests["passed"], 1)

    async def test_strict_validation_and_unknown_tool(self) -> None:
        executor = ReadOnlyMcpToolExecutor(backend=StubSentinelBackend())
        with self.assertRaises(UnknownMcpToolError):
            await executor.execute("delete_database", {})

        with self.assertRaises(McpToolValidationError):
            await executor.execute(
                "health_check",
                {"project_id": str(uuid4()), "target_url": "http://127.0.0.1:8080/internal"},
            )

        unsafe_executor = ReadOnlyMcpToolExecutor(backend=StubSentinelBackend(unsafe_method=True))
        with self.assertRaises(McpToolValidationError):
            await unsafe_executor.execute(
                "run_api_tests",
                {"project_id": str(uuid4()), "endpoint_id": str(uuid4())},
            )

    async def test_timeout_guard_triggers_cleanly(self) -> None:
        executor = ReadOnlyMcpToolExecutor(backend=StubSentinelBackend(delay_seconds=1.5), max_timeout_seconds=10.0)
        with self.assertRaises(McpToolTimeoutError):
            await executor.execute(
                "query_logs",
                {"project_id": str(uuid4()), "timeout_seconds": 0.5},
            )

    async def test_mcp_json_rpc_server_dispatch(self) -> None:
        executor = ReadOnlyMcpToolExecutor(backend=StubSentinelBackend())
        server = McpServer(executor=executor)

        init_resp = await server.handle_rpc(McpJsonRpcRequest(id=1, method="initialize"))
        self.assertEqual(init_resp.result["serverInfo"]["name"], "api-sentinel-pro-mcp")

        list_resp = await server.handle_rpc(McpJsonRpcRequest(id=2, method="tools/list"))
        tool_names = [t["name"] for t in list_resp.result["tools"]]
        self.assertEqual(
            tool_names,
            ["health_check", "query_logs", "fetch_traces", "get_root_cause_report", "run_api_tests"],
        )

        call_resp = await server.handle_rpc(
            McpJsonRpcRequest(
                id=3,
                method="tools/call",
                params={
                    "name": "health_check",
                    "arguments": {"project_id": str(uuid4()), "target_url": "https://api.example.com/ok"},
                },
            )
        )
        self.assertIsNone(call_resp.error)
        self.assertFalse(call_resp.result["isError"])

        bad_resp = await server.handle_rpc(
            McpJsonRpcRequest(
                id=4,
                method="tools/call",
                params={"name": "nonexistent_tool", "arguments": {}},
            )
        )
        self.assertEqual(bad_resp.error.code, -32601)


if __name__ == "__main__":
    unittest.main()
