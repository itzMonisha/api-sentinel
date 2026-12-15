from __future__ import annotations

import time
import uuid
from typing import Any, Optional

from pydantic import BaseModel, ConfigDict

from app.redis_helpers.cache_keys import CacheKeyHasher

_RATE_LIMIT_LUA = """
local now = tonumber(ARGV[1])
local windowStart = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
local ttlMs = tonumber(ARGV[5])

redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', windowStart)
local current = redis.call('ZCARD', KEYS[1])
if current >= limit then
    local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
    local resetMs = ttlMs
    if oldest[2] then
        resetMs = math.max(0, (tonumber(oldest[2]) + ttlMs) - now)
    end
    return {0, current, math.ceil(resetMs / 1000)}
end
redis.call('ZADD', KEYS[1], now, ARGV[4])
redis.call('PEXPIRE', KEYS[1], ttlMs)
return {1, current + 1, math.ceil(ttlMs / 1000)}
"""


class RateLimitDecision(BaseModel):
    model_config = ConfigDict(extra="forbid")

    allowed: bool
    remaining: int
    reset_after_seconds: int
    current_count: int
    degraded_fallback: bool = False


class AsyncDistributedRateLimiter:
    """Atomic Redis sliding-window distributed rate limiter."""

    def __init__(self, redis_client: Any) -> None:
        self._redis = redis_client

    @staticmethod
    def rate_limit_key(scope: str, subject: str) -> str:
        clean_scope = CacheKeyHasher.sanitize_segment(scope)
        subject_hash = CacheKeyHasher.sha256_hex(subject or "anonymous")[:24]
        return f"sentinel:ratelimit:{clean_scope}:{subject_hash}"

    async def check_limit(
        self,
        scope: str,
        subject: str,
        max_requests: int,
        window_seconds: int = 60,
        now_ms: Optional[int] = None,
    ) -> RateLimitDecision:
        limit = max(1, int(max_requests))
        win_ms = max(1000, int(window_seconds) * 1000)
        ts_ms = now_ms if now_ms is not None else int(time.time() * 1000)
        window_start_ms = ts_ms - win_ms
        key = self.rate_limit_key(scope, subject)
        member = f"{ts_ms}:{uuid.uuid4().hex[:8]}"

        try:
            res = await self._redis.eval(
                _RATE_LIMIT_LUA,
                1,
                key,
                str(ts_ms),
                str(window_start_ms),
                str(limit),
                member,
                str(win_ms),
            )
            allowed = int(res[0]) == 1
            current_count = int(res[1])
            reset_after = int(res[2])
            return RateLimitDecision(
                allowed=allowed,
                remaining=max(0, limit - current_count),
                reset_after_seconds=reset_after,
                current_count=current_count,
                degraded_fallback=False,
            )
        except Exception:
            return RateLimitDecision(
                allowed=True,
                remaining=limit,
                reset_after_seconds=max(1, int(window_seconds)),
                current_count=0,
                degraded_fallback=True,
            )
