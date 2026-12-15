from __future__ import annotations

import logging
from contextlib import asynccontextmanager
from typing import AsyncIterator

import httpx
import redis.asyncio as aioredis
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.api.routes.health import router as health_router
from app.api.routes.internal import router as internal_router
from app.assistant.chat_service import DeveloperAssistantService
from app.assistant.vector_memory import QdrantMemoryStore
from app.core.config import Settings, get_settings
from app.core.context import get_correlation_id, get_request_id
from app.core.logging import configure_logging
from app.core.middleware import CorrelationContextMiddleware
from app.mcp.backends import HttpSentinelBackendProvider, SentinelBackendProvider
from app.mcp.server import McpServer, router as mcp_router
from app.mcp.tools import ReadOnlyMcpToolExecutor
from app.redis_helpers.sliding_window import AsyncSlidingWindowMetrics
from app.schemas.common import ApiEnvelope, ErrorDetail

logger = logging.getLogger("api_sentinel.main")


def create_app(
    settings: Settings | None = None,
    backend_provider_override: SentinelBackendProvider | None = None,
) -> FastAPI:
    cfg = settings or get_settings()
    configure_logging(service_name=cfg.service_name, env=cfg.app_env, level=cfg.log_level)

    @asynccontextmanager
    async def lifespan(app_instance: FastAPI) -> AsyncIterator[None]:
        http_limits = httpx.Limits(
            max_connections=cfg.http_max_connections,
            max_keepalive_connections=cfg.http_max_keepalive_connections,
        )
        http_timeout = httpx.Timeout(
            connect=cfg.http_connect_timeout_seconds,
            read=cfg.http_read_timeout_seconds,
            write=cfg.http_read_timeout_seconds,
            pool=2.0,
        )
        http_client = httpx.AsyncClient(limits=http_limits, timeout=http_timeout)

        redis_pool = aioredis.ConnectionPool.from_url(
            cfg.redis_url,
            max_connections=cfg.redis_max_connections,
            socket_timeout=cfg.redis_socket_timeout_seconds,
            socket_connect_timeout=cfg.redis_socket_timeout_seconds,
            decode_responses=True,
        )
        redis_client = aioredis.Redis(connection_pool=redis_pool)
        sliding_window = AsyncSlidingWindowMetrics(redis_client)

        backend_provider: SentinelBackendProvider = backend_provider_override or HttpSentinelBackendProvider(
            http_client=http_client,
            backend_base_url=cfg.backend_base_url,
            internal_service_token=cfg.internal_service_token,
            sliding_window=sliding_window,
        )
        mcp_executor = ReadOnlyMcpToolExecutor(
            backend=backend_provider,
            max_timeout_seconds=cfg.mcp_max_timeout_seconds,
        )
        mcp_server = McpServer(executor=mcp_executor)
        memory_store = QdrantMemoryStore(
            http_client=http_client,
            base_url=cfg.qdrant_url,
            collection=cfg.qdrant_collection,
            api_key=cfg.qdrant_api_key,
        )
        assistant_service = DeveloperAssistantService(
            settings=cfg,
            http_client=http_client,
            redis_client=redis_client,
            backend_provider=backend_provider,
            mcp_executor=mcp_executor,
            memory_store=memory_store,
        )

        app_instance.state.settings = cfg
        app_instance.state.http_client = http_client
        app_instance.state.redis_client = redis_client
        app_instance.state.sliding_window = sliding_window
        app_instance.state.backend_provider = backend_provider
        app_instance.state.mcp_executor = mcp_executor
        app_instance.state.mcp_server = mcp_server
        app_instance.state.assistant_service = assistant_service

        logger.info("API Sentinel AI & MCP service started (env=%s)", cfg.app_env)
        try:
            yield
        finally:
            await http_client.aclose()
            await redis_client.aclose()
            await redis_pool.disconnect()
            logger.info("API Sentinel AI & MCP service shut down cleanly")

    application = FastAPI(
        title="API Sentinel Pro — AI & MCP Service",
        version="0.1.0",
        lifespan=lifespan,
    )
    application.add_middleware(CorrelationContextMiddleware)

    @application.exception_handler(RequestValidationError)
    async def validation_exception_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
        envelope = ApiEnvelope(
            success=False,
            error=ErrorDetail(
                error_code="VALIDATION_ERROR",
                title="Request Validation Failed",
                detail=str(exc.errors()),
                status=422,
                correlation_id=get_correlation_id(),
                request_id=get_request_id(),
            ),
            correlation_id=get_correlation_id(),
            request_id=get_request_id(),
        )
        return JSONResponse(status_code=422, content=envelope.model_dump(mode="json"))

    application.include_router(health_router)
    application.include_router(internal_router)
    application.include_router(mcp_router)
    return application


app = create_app()
