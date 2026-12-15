from __future__ import annotations

import logging
import re
import time
import uuid

from fastapi import Request, Response
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint

from app.core.context import correlation_id_var, request_id_var

logger = logging.getLogger("api_sentinel.http")

_SAFE_ID_RE = re.compile(r"^[A-Za-z0-9._-]{1,64}$")


def _normalize_id(raw: str | None) -> str:
    if raw:
        candidate = raw.strip()
        if _SAFE_ID_RE.match(candidate):
            return candidate
    return str(uuid.uuid4())


class CorrelationContextMiddleware(BaseHTTPMiddleware):
    """Propagates or generates X-Correlation-ID and X-Request-ID per HTTP request."""

    CORRELATION_HEADER = "X-Correlation-ID"
    REQUEST_HEADER = "X-Request-ID"

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        correlation_id = _normalize_id(request.headers.get(self.CORRELATION_HEADER))
        request_id = _normalize_id(request.headers.get(self.REQUEST_HEADER))

        corr_token = correlation_id_var.set(correlation_id)
        req_token = request_id_var.set(request_id)
        start_ns = time.perf_counter_ns()

        try:
            response = await call_next(request)
            elapsed_ms = round((time.perf_counter_ns() - start_ns) / 1_000_000, 2)
            response.headers[self.CORRELATION_HEADER] = correlation_id
            response.headers[self.REQUEST_HEADER] = request_id
            logger.info(
                "HTTP %s %s -> %s (%.2fms)",
                request.method,
                request.url.path,
                response.status_code,
                elapsed_ms,
                extra={
                    "extra_fields": {
                        "http_method": request.method,
                        "path": request.url.path,
                        "status_code": response.status_code,
                        "duration_ms": elapsed_ms,
                    }
                },
            )
            return response
        finally:
            correlation_id_var.reset(corr_token)
            request_id_var.reset(req_token)
