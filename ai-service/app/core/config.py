from __future__ import annotations

import os
from functools import lru_cache
from pydantic import BaseModel, Field


class Settings(BaseModel):
    service_name: str = Field(default="api-sentinel-ai")
    app_env: str = Field(default_factory=lambda: os.getenv("APP_ENV", "local"))
    log_level: str = Field(default_factory=lambda: os.getenv("LOG_LEVEL", "INFO"))
    host: str = Field(default_factory=lambda: os.getenv("HOST", "0.0.0.0"))
    port: int = Field(default_factory=lambda: int(os.getenv("PORT", "8001")))

    # Upstream Spring Boot API Gateway
    backend_base_url: str = Field(
        default_factory=lambda: os.getenv("BACKEND_BASE_URL", "http://localhost:8080")
    )
    internal_service_token: str = Field(
        default_factory=lambda: os.getenv("INTERNAL_SERVICE_TOKEN", "dev-internal-token-change-in-prod")
    )

    # Redis connection & pool settings
    redis_url: str = Field(default_factory=lambda: os.getenv("REDIS_URL", "redis://localhost:6379/0"))
    redis_max_connections: int = Field(
        default_factory=lambda: int(os.getenv("REDIS_MAX_CONNECTIONS", "50"))
    )
    redis_socket_timeout_seconds: float = Field(
        default_factory=lambda: float(os.getenv("REDIS_SOCKET_TIMEOUT_SECONDS", "2.0"))
    )

    # Outbound HTTP pool & timeout guards
    http_max_connections: int = Field(
        default_factory=lambda: int(os.getenv("HTTP_MAX_CONNECTIONS", "100"))
    )
    http_max_keepalive_connections: int = Field(
        default_factory=lambda: int(os.getenv("HTTP_MAX_KEEPALIVE_CONNECTIONS", "20"))
    )
    http_connect_timeout_seconds: float = Field(
        default_factory=lambda: float(os.getenv("HTTP_CONNECT_TIMEOUT_SECONDS", "3.0"))
    )
    http_read_timeout_seconds: float = Field(
        default_factory=lambda: float(os.getenv("HTTP_READ_TIMEOUT_SECONDS", "15.0"))
    )

    # MCP tool safety & timeout guards
    mcp_default_timeout_seconds: float = Field(
        default_factory=lambda: float(os.getenv("MCP_DEFAULT_TIMEOUT_SECONDS", "5.0"))
    )
    mcp_max_timeout_seconds: float = Field(
        default_factory=lambda: float(os.getenv("MCP_MAX_TIMEOUT_SECONDS", "15.0"))
    )
    allow_local_probe_targets: bool = Field(
        default_factory=lambda: os.getenv("ALLOW_LOCAL_PROBE_TARGETS", "false").lower() == "true"
    )

    # Developer assistant integrations
    chat_llm_base_url: str = Field(
        default_factory=lambda: os.getenv("CHAT_LLM_BASE_URL", "http://localhost:11434/v1").rstrip("/")
    )
    chat_llm_api_key: str = Field(default_factory=lambda: os.getenv("CHAT_LLM_API_KEY", ""))
    chat_llm_model: str = Field(default_factory=lambda: os.getenv("CHAT_LLM_MODEL", "local-model"))
    chat_total_token_budget: int = Field(
        default_factory=lambda: int(os.getenv("CHAT_TOTAL_TOKEN_BUDGET", "8192"))
    )
    chat_completion_token_budget: int = Field(
        default_factory=lambda: int(os.getenv("CHAT_COMPLETION_TOKEN_BUDGET", "1024"))
    )
    chat_session_ttl_seconds: int = Field(
        default_factory=lambda: int(os.getenv("CHAT_SESSION_TTL_SECONDS", "3600"))
    )
    chat_max_tool_calls: int = Field(
        default_factory=lambda: int(os.getenv("CHAT_MAX_TOOL_CALLS", "4"))
    )
    chat_completion_timeout_seconds: float = Field(
        default_factory=lambda: float(os.getenv("CHAT_COMPLETION_TIMEOUT_SECONDS", "45"))
    )
    qdrant_url: str = Field(default_factory=lambda: os.getenv("QDRANT_URL", "http://localhost:6333").rstrip("/"))
    qdrant_api_key: str = Field(default_factory=lambda: os.getenv("QDRANT_API_KEY", ""))
    qdrant_collection: str = Field(
        default_factory=lambda: os.getenv("QDRANT_COLLECTION", "assistant_memory")
    )


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
