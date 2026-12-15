from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Request

from app.mcp.tools import (
    McpToolTimeoutError,
    McpToolValidationError,
    ReadOnlyMcpToolExecutor,
    UnknownMcpToolError,
)
from app.schemas.mcp import McpJsonRpcError, McpJsonRpcRequest, McpJsonRpcResponse

router = APIRouter(prefix="/mcp", tags=["mcp"])


class McpServer:
    """JSON-RPC 2.0 MCP server dispatching read-only API Sentinel tools."""

    PROTOCOL_VERSION = "2024-11-05"

    def __init__(self, executor: ReadOnlyMcpToolExecutor) -> None:
        self._executor = executor

    async def handle_rpc(self, request: McpJsonRpcRequest) -> McpJsonRpcResponse:
        method = request.method
        if method == "initialize":
            return McpJsonRpcResponse(
                id=request.id,
                result={
                    "protocolVersion": self.PROTOCOL_VERSION,
                    "serverInfo": {
                        "name": "api-sentinel-pro-mcp",
                        "version": "0.1.0",
                    },
                    "capabilities": {
                        "tools": {"listChanged": False},
                    },
                },
            )
        if method == "ping":
            return McpJsonRpcResponse(id=request.id, result={"status": "ok"})

        if method == "tools/list":
            tools = [t.model_dump(mode="json") for t in self._executor.list_tools()]
            return McpJsonRpcResponse(id=request.id, result={"tools": tools})

        if method == "tools/call":
            tool_name = request.params.get("name")
            arguments = request.params.get("arguments", {})
            if not isinstance(tool_name, str) or not tool_name:
                return McpJsonRpcResponse(
                    id=request.id,
                    error=McpJsonRpcError(
                        code=-32602,
                        message="Missing required 'name' parameter in tools/call",
                    ),
                )
            try:
                output = await self._executor.execute(tool_name, arguments)
                return McpJsonRpcResponse(
                    id=request.id,
                    result={
                        "content": [{"type": "json", "json": output}],
                        "isError": False,
                    },
                )
            except UnknownMcpToolError as exc:
                return McpJsonRpcResponse(
                    id=request.id,
                    error=McpJsonRpcError(code=-32601, message=str(exc)),
                )
            except McpToolValidationError as exc:
                return McpJsonRpcResponse(
                    id=request.id,
                    error=McpJsonRpcError(
                        code=-32602,
                        message=str(exc),
                        data={"validation_errors": exc.errors},
                    ),
                )
            except McpToolTimeoutError as exc:
                return McpJsonRpcResponse(
                    id=request.id,
                    error=McpJsonRpcError(code=-32001, message=str(exc)),
                )
            except Exception as exc:
                return McpJsonRpcResponse(
                    id=request.id,
                    error=McpJsonRpcError(code=-32603, message=f"Tool execution failed: {exc}"),
                )

        return McpJsonRpcResponse(
            id=request.id,
            error=McpJsonRpcError(code=-32601, message=f"Unsupported MCP method: {method}"),
        )


def _get_mcp_server(request: Request) -> McpServer:
    return request.app.state.mcp_server


@router.get("/tools")
async def list_mcp_tools(request: Request) -> dict[str, Any]:
    server = _get_mcp_server(request)
    rpc_resp = await server.handle_rpc(McpJsonRpcRequest(id="list", method="tools/list"))
    return rpc_resp.result or {"tools": []}


@router.post("")
async def mcp_jsonrpc_endpoint(payload: McpJsonRpcRequest, request: Request) -> McpJsonRpcResponse:
    server = _get_mcp_server(request)
    return await server.handle_rpc(payload)
