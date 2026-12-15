from __future__ import annotations

import math
import time
import uuid
from typing import Any, Iterable, Optional

from app.schemas.telemetry import SlidingWindowStats

_SLIDING_WINDOW_RECORD_LUA = """
redis.call('ZADD', KEYS[1], tonumber(ARGV[1]), ARGV[2])
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', tonumber(ARGV[3]))
local count = redis.call('ZCARD', KEYS[1])
local maxEntries = tonumber(ARGV[4])
if count > maxEntries then
    redis.call('ZREMRANGEBYRANK', KEYS[1], 0, count - maxEntries - 1)
end
redis.call('PEXPIRE', KEYS[1], tonumber(ARGV[5]))

redis.call('LPUSH', KEYS[2], ARGV[6])
redis.call('LTRIM', KEYS[2], 0, tonumber(ARGV[7]))
redis.call('PEXPIRE', KEYS[2], tonumber(ARGV[5]))
return redis.call('ZCARD', KEYS[1])
"""


class AsyncSlidingWindowMetrics:
    """Bounded Redis sliding-window counters & latency statistics helper."""

    DEFAULT_WINDOW_MS = 24 * 60 * 60 * 1000
    DEFAULT_MAX_ENTRIES = 1440
    DEFAULT_RING_CAPACITY = 300
    DEFAULT_TTL_MS = 25 * 60 * 60 * 1000

    def __init__(self, redis_client: Any) -> None:
        self._redis = redis_client

    @staticmethod
    def window_key(endpoint_id: str) -> str:
        return f"sentinel:metrics:ep:{endpoint_id}:win"

    @staticmethod
    def ring_key(endpoint_id: str) -> str:
        return f"sentinel:metrics:ep:{endpoint_id}:ring"

    async def record_sample(
        self,
        endpoint_id: str,
        status_code: int,
        success: bool,
        latency_ms: int,
        timestamp_ms: Optional[int] = None,
    ) -> int:
        now_ms = timestamp_ms if timestamp_ms is not None else int(time.time() * 1000)
        cutoff_ms = now_ms - self.DEFAULT_WINDOW_MS
        uid = uuid.uuid4().hex[:8]
        clamped_latency = max(0, int(latency_ms))
        member = f"{now_ms}:{int(status_code)}:{1 if success else 0}:{clamped_latency}:{uid}"

        res = await self._redis.eval(
            _SLIDING_WINDOW_RECORD_LUA,
            2,
            self.window_key(endpoint_id),
            self.ring_key(endpoint_id),
            str(now_ms),
            member,
            str(cutoff_ms),
            str(self.DEFAULT_MAX_ENTRIES),
            str(self.DEFAULT_TTL_MS),
            str(clamped_latency),
            str(self.DEFAULT_RING_CAPACITY - 1),
        )
        return int(res or 0)

    async def get_window_stats(
        self,
        endpoint_id: str,
        lookback_seconds: int = 3600,
        now_ms: Optional[int] = None,
    ) -> SlidingWindowStats:
        current_ms = now_ms if now_ms is not None else int(time.time() * 1000)
        since_ms = current_ms - max(1, lookback_seconds) * 1000
        return await self.get_window_stats_between(endpoint_id, since_ms, current_ms)

    async def get_window_stats_between(
        self,
        endpoint_id: str,
        since_ms: int,
        until_ms: int,
    ) -> SlidingWindowStats:
        raw_members = await self._redis.zrangebyscore(
            self.window_key(endpoint_id),
            since_ms,
            until_ms,
        )
        return self.aggregate_members(raw_members)

    async def get_window_latencies(
        self,
        endpoint_id: str,
        since_ms: int,
        until_ms: int,
    ) -> list[int]:
        raw_members = await self._redis.zrangebyscore(
            self.window_key(endpoint_id),
            since_ms,
            until_ms,
        )
        return [
            latency
            for member in raw_members
            if (latency := self._sample_fields(member)) is not None
        ]

    async def get_recent_error_samples(
        self,
        endpoint_id: str,
        since_ms: int,
        until_ms: int,
        limit: int = 5,
    ) -> list[dict[str, int]]:
        raw_members = await self._redis.zrangebyscore(
            self.window_key(endpoint_id),
            since_ms,
            until_ms,
        )
        samples: list[dict[str, int]] = []
        for raw in reversed(raw_members):
            text = raw.decode("utf-8") if isinstance(raw, bytes) else str(raw)
            parts = text.split(":")
            if len(parts) < 4:
                continue
            try:
                timestamp_ms, status_code, success, latency_ms = map(int, parts[:4])
            except ValueError:
                continue
            if success == 0:
                samples.append({
                    "timestamp_ms": timestamp_ms,
                    "status_code": status_code,
                    "latency_ms": latency_ms,
                })
                if len(samples) >= max(1, limit):
                    break
        return samples

    async def get_recent_latencies(self, endpoint_id: str, limit: int = 100) -> list[int]:
        bounded = max(1, min(limit, self.DEFAULT_RING_CAPACITY))
        raw = await self._redis.lrange(self.ring_key(endpoint_id), 0, bounded - 1)
        result: list[int] = []
        for item in raw:
            val = item.decode("utf-8") if isinstance(item, bytes) else str(item)
            try:
                result.append(int(val))
            except ValueError:
                continue
        return result

    @classmethod
    def aggregate_members(cls, members: Iterable[str | bytes]) -> SlidingWindowStats:
        latencies: list[int] = []
        successes = 0
        total = 0

        for raw in members:
            text = raw.decode("utf-8") if isinstance(raw, bytes) else str(raw)
            parts = text.split(":")
            if len(parts) < 4:
                continue
            try:
                ok = parts[2] == "1"
                lat = int(parts[3])
            except ValueError:
                continue
            total += 1
            if ok:
                successes += 1
            latencies.append(lat)

        if total == 0:
            return SlidingWindowStats()

        latencies.sort()
        errors = total - successes
        avg_ms = round(sum(latencies) / total, 2)
        error_rate = round(errors / total, 4)

        return SlidingWindowStats(
            total_count=total,
            success_count=successes,
            error_count=errors,
            error_rate=error_rate,
            avg_latency_ms=avg_ms,
            min_latency_ms=latencies[0],
            max_latency_ms=latencies[-1],
            p50_latency_ms=cls._percentile(latencies, 0.50),
            p95_latency_ms=cls._percentile(latencies, 0.95),
            p99_latency_ms=cls._percentile(latencies, 0.99),
        )

    @staticmethod
    def _sample_fields(raw: str | bytes) -> Optional[int]:
        text = raw.decode("utf-8") if isinstance(raw, bytes) else str(raw)
        parts = text.split(":")
        if len(parts) < 4:
            return None
        try:
            return int(parts[3])
        except ValueError:
            return None

    @staticmethod
    def _percentile(sorted_vals: list[int], q: float) -> float:
        if not sorted_vals:
            return 0.0
        idx = max(0, min(math.ceil(q * len(sorted_vals)) - 1, len(sorted_vals) - 1))
        return float(sorted_vals[idx])
