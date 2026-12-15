from __future__ import annotations

import asyncio
import logging
from typing import Any

from pydantic import ValidationError

from app.mcp.backends import SentinelBackendProvider
from app.schemas.mcp import (
    FetchTracesToolInput,
    HealthCheckToolInput,
    McpToolDefinition,
    QueryLogsToolInput,
    RootCauseReportToolInput,
    RunApiTestsToolInput,
)

logger = logging.getLogger("api_sentinel.mcp.tools")


class McpToolValidationError(Exception):
    """Raised when MCP tool arguments fail strict schema or safety validation."""

    def __init__(self, message: str, errors: list[dict[str, Any]] | None = None) -> None:
        super().__init__(message)
        self.errors = errors or []


class McpToolTimeoutError(Exception):
    """Raised when an MCP tool exceeds its bounded timeout guard."""


class UnknownMcpToolError(Exception):
    """Raised when an unknown MCP tool name is invoked."""


class ReadOnlyMcpToolExecutor:
    """Registry and execution guard for read-only API Sentinel MCP tools."""

    SAFE_READ_METHODS = {"GET", "HEAD", "OPTIONS"}

    def __init__(
        self,
        backend: SentinelBackendProvider,
        max_timeout_seconds: float = 15.0,
    ) -> None:
        self._backend = backend
        self._max_timeout_seconds = max(1.0, float(max_timeout_seconds))

    def list_tools(self) -> list[McpToolDefinition]:
        return [
            McpToolDefinition(
                name="health_check",
                description="Read-only health probe and bounded sliding-window latency check for an API endpoint or safe public URL.",
                read_only=True,
                input_schema=HealthCheckToolInput.model_json_schema(),
            ),
            McpToolDefinition(
                name="query_logs",
                description="Read-only bounded query over sanitized application and probe logs scoped to a single project.",
                read_only=True,
                input_schema=QueryLogsToolInput.model_json_schema(),
            ),
            McpToolDefinition(
                name="fetch_traces",
                description="Read-only lookup of distributed trace spans by correlation_id or endpoint_id within a bounded lookback window.",
                read_only=True,
                input_schema=FetchTracesToolInput.model_json_schema(),
            ),
            McpToolDefinition(
                name="get_root_cause_report",
                description="Read-only lookup of a saved root-cause report scoped to the current project.",
                read_only=True,
                input_schema=RootCauseReportToolInput.model_json_schema(),
            ),
            McpToolDefinition(
                name="run_api_tests",
                description="Executes safe, read-only API checks (GET/HEAD/OPTIONS only) or dry-run validation for a project test suite or endpoint.",
                read_only=True,
                input_schema=RunApiTestsToolInput.model_json_schema(),
            ),
        ]

    async def execute(self, tool_name: str, arguments: dict[str, Any] | None) -> dict[str, Any]:
        args = arguments if arguments is not None else {}
        if not isinstance(args, dict):
            raise McpToolValidationError("Tool arguments must be a JSON object")

        if tool_name == "health_check":
            return await self._run_health_check(args)
        if tool_name == "query_logs":
            return await self._run_query_logs(args)
        if tool_name == "fetch_traces":
            return await self._run_fetch_traces(args)
        if tool_name == "get_root_cause_report":
            params = self._validate(RootCauseReportToolInput, args)
            result = await self._run_with_timeout(
                "get_root_cause_report",
                params.timeout_seconds,
                self._backend.fetch_root_cause_report(params),
            )
            return result
        if tool_name == "run_api_tests":
            return await self._run_api_tests(args)
        raise UnknownMcpToolError(f"Unknown MCP tool: '{tool_name}'")

    def _effective_timeout(self, requested_seconds: float) -> float:
        return min(max(0.1, float(requested_seconds)), self._max_timeout_seconds)

    async def _run_with_timeout(self, tool_name: str, timeout_seconds: float, coro: Any) -> Any:
        bounded_timeout = self._effective_timeout(timeout_seconds)
        logger.info("Executing read-only MCP tool '%s' (timeout=%.2fs)", tool_name, bounded_timeout)
        try:
            return await asyncio.wait_for(coro, timeout=bounded_timeout)
        except asyncio.TimeoutError as exc:
            logger.warning("MCP tool '%s' exceeded timeout guard of %.2fs", tool_name, bounded_timeout)
            raise McpToolTimeoutError(
                f"MCP tool '{tool_name}' timed out after {bounded_timeout:.2f}s"
            ) from exc

    async def _run_health_check(self, raw: dict[str, Any]) -> dict[str, Any]:
        params = self._validate(HealthCheckToolInput, raw)
        result = await self._run_with_timeout(
            "health_check",
            params.timeout_seconds,
            self._backend.probe_health(params),
        )
        return result.model_dump(mode="json")

    async def _run_query_logs(self, raw: dict[str, Any]) -> dict[str, Any]:
        params = self._validate(QueryLogsToolInput, raw)
        result = await self._run_with_timeout(
            "query_logs",
            params.timeout_seconds,
            self._backend.query_logs(params),
        )
        return result.model_dump(mode="json")

    async def _run_fetch_traces(self, raw: dict[str, Any]) -> dict[str, Any]:
        params = self._validate(FetchTracesToolInput, raw)
        result = await self._run_with_timeout(
            "fetch_traces",
            params.timeout_seconds,
            self._backend.fetch_traces(params),
        )
        return result.model_dump(mode="json")

    async def _run_api_tests(self, raw: dict[str, Any]) -> dict[str, Any]:
        params = self._validate(RunApiTestsToolInput, raw)
        result = await self._run_with_timeout(
            "run_api_tests",
            params.timeout_seconds,
            self._backend.run_read_only_api_tests(params),
        )
        for item in result.results:
            if item.status != "SKIPPED" and item.http_method not in self.SAFE_READ_METHODS:
                raise McpToolValidationError(
                    f"Mutating HTTP method '{item.http_method}' blocked by read-only MCP guard"
                )
        return result.model_dump(mode="json")

    @staticmethod
    def _validate(schema_cls: Any, raw: dict[str, Any]) -> Any:
        try:
            return schema_cls.model_validate(raw)
        except ValidationError as exc:
            raise McpToolValidationError(
                f"Invalid input for {schema_cls.__name__}: {exc.error_count()} validation error(s)",
                errors=exc.errors(),
            ) from exc
