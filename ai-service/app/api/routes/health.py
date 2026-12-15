from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Request

from app.core.context import get_correlation_id, get_request_id

router = APIRouter(tags=["health"])


@router.get("/healthz")
async def healthz(request: Request) -> dict[str, Any]:
    settings = request.app.state.settings
    return {
        "status": "UP",
        "service": settings.service_name,
        "env": settings.app_env,
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "correlation_id": get_correlation_id(),
        "request_id": get_request_id(),
    }


@router.get("/readyz")
async def readyz(request: Request) -> dict[str, Any]:
    redis_ok = False
    redis_client = getattr(request.app.state, "redis_client", None)
    if redis_client is not None:
        try:
            await redis_client.ping()
            redis_ok = True
        except Exception:
            redis_ok = False

    return {
        "status": "READY" if redis_ok else "DEGRADED",
        "components": {
            "redis": "UP" if redis_ok else "UNREACHABLE",
            "mcp_tools": len(request.app.state.mcp_executor.list_tools()),
        },
        "correlation_id": get_correlation_id(),
        "request_id": get_request_id(),
    }
