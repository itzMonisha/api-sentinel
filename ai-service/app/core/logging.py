from __future__ import annotations

import json
import logging
import re
from datetime import datetime, timezone
from typing import Any

from app.core.context import get_correlation_id, get_request_id

_BEARER_RE = re.compile(r"(Bearer\s+)[A-Za-z0-9\-._~+/]+=*", re.IGNORECASE)
_SECRET_KV_RE = re.compile(
    r'("?(?:password|secret|token|api_key|authorization)"?\s*[:=]\s*"?)([^"\s,}]+)',
    re.IGNORECASE,
)


def redact_sensitive(value: str) -> str:
    masked = _BEARER_RE.sub(r"\1[REDACTED]", value)
    masked = _SECRET_KV_RE.sub(r"\1[REDACTED]", masked)
    return masked


class StructuredJsonFormatter(logging.Formatter):
    """Formats log records as single-line JSON with correlation & request IDs."""

    def __init__(self, service_name: str, env: str) -> None:
        super().__init__()
        self.service_name = service_name
        self.env = env

    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, Any] = {
            "timestamp": datetime.fromtimestamp(record.created, tz=timezone.utc).isoformat(),
            "level": record.levelname,
            "service": self.service_name,
            "env": self.env,
            "logger": record.name,
            "correlation_id": getattr(record, "correlation_id", None) or get_correlation_id(),
            "request_id": getattr(record, "request_id", None) or get_request_id(),
            "message": redact_sensitive(record.getMessage()),
        }
        extra_fields = getattr(record, "extra_fields", None)
        if isinstance(extra_fields, dict):
            for k, v in extra_fields.items():
                payload[k] = redact_sensitive(v) if isinstance(v, str) else v

        if record.exc_info:
            payload["exception"] = redact_sensitive(self.formatException(record.exc_info))

        return json.dumps(payload, default=str, ensure_ascii=False)


def configure_logging(service_name: str, env: str, level: str = "INFO") -> None:
    root = logging.getLogger()
    root.setLevel(getattr(logging, level.upper(), logging.INFO))
    handler = logging.StreamHandler()
    handler.setFormatter(StructuredJsonFormatter(service_name=service_name, env=env))
    root.handlers.clear()
    root.addHandler(handler)
