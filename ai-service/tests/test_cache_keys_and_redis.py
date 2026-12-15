from __future__ import annotations

import unittest
from typing import Any

from app.redis_helpers.cache_keys import CacheKeyHasher
from app.redis_helpers.rate_limiter import AsyncDistributedRateLimiter
from app.redis_helpers.response_cache import AsyncResponseCache
from app.redis_helpers.sliding_window import AsyncSlidingWindowMetrics


class FakeAsyncRedis:
    """Minimal deterministic async Redis fake for unit testing helpers offline."""

    def __init__(self) -> None:
        self.kv: dict[str, tuple[str, int | None]] = {}
        self.zsets: dict[str, dict[str, float]] = {}
        self.lists: dict[str, list[str]] = {}
        self.fail_eval = False

    async def get(self, key: str) -> str | None:
        entry = self.kv.get(key)
        return entry[0] if entry else None

    async def set(self, key: str, value: str, ex: int | None = None) -> bool:
        self.kv[key] = (value, ex)
        return True

    async def delete(self, key: str) -> int:
        return 1 if self.kv.pop(key, None) is not None else 0

    async def zrangebyscore(self, key: str, min_score: float, max_score: float) -> list[str]:
        zset = self.zsets.get(key, {})
        return [m for m, score in sorted(zset.items(), key=lambda kv: kv[1]) if min_score <= score <= max_score]

    async def lrange(self, key: str, start: int, end: int) -> list[str]:
        arr = self.lists.get(key, [])
        return arr[start : end + 1]

    async def eval(self, script: str, numkeys: int, *args: Any) -> Any:
        if self.fail_eval:
            raise RuntimeError("Redis unreachable")
        if "LPUSH" in script:
            win_key, ring_key = args[0], args[1]
            now_ms = float(args[2])
            member = str(args[3])
            cutoff_ms = float(args[4])
            max_entries = int(args[5])
            lat_val = str(args[7])
            max_ring_idx = int(args[8])

            zset = self.zsets.setdefault(win_key, {})
            zset[member] = now_ms
            for k in [m for m, s in zset.items() if s <= cutoff_ms]:
                del zset[k]
            if len(zset) > max_entries:
                ordered = sorted(zset.items(), key=lambda kv: kv[1])
                for m, _ in ordered[: len(zset) - max_entries]:
                    del zset[m]

            ring = self.lists.setdefault(ring_key, [])
            ring.insert(0, lat_val)
            del ring[max_ring_idx + 1 :]
            return len(zset)

        # Distributed rate-limit Lua branch
        rl_key = args[0]
        now_ms = float(args[1])
        win_start = float(args[2])
        limit = int(args[3])
        member = str(args[4])
        ttl_ms = int(args[5])

        zset = self.zsets.setdefault(rl_key, {})
        for k in [m for m, s in zset.items() if s <= win_start]:
            del zset[k]
        current = len(zset)
        if current >= limit:
            oldest = min(zset.values()) if zset else now_ms
            reset_s = max(1, int((oldest + ttl_ms - now_ms + 999) // 1000))
            return [0, current, reset_s]
        zset[member] = now_ms
        return [1, current + 1, int((ttl_ms + 999) // 1000)]


class TestCacheKeysAndRedisHelpers(unittest.IsolatedAsyncioTestCase):
    def test_cache_key_hashing_determinism_and_sanitization(self) -> None:
        k1 = CacheKeyHasher.build_key("AI / Anomalies", "Ep 1", {"b": 2, "a": 1, "nested": {"y": 9, "x": 8}})
        k2 = CacheKeyHasher.build_key("ai___anomalies", "ep_1", {"nested": {"x": 8, "y": 9}, "a": 1, "b": 2})
        k3 = CacheKeyHasher.build_key("ai___anomalies", "ep_1", {"nested": {"x": 8, "y": 10}, "a": 1, "b": 2})

        self.assertEqual(k1, k2)
        self.assertNotEqual(k1, k3)
        self.assertTrue(k1.startswith("sentinel:cache:ai___anomalies:ep_1:"))
        self.assertEqual(len(k1.rsplit(":", 1)[1]), 32)

    async def test_sliding_window_counters_and_percentiles(self) -> None:
        redis_fake = FakeAsyncRedis()
        metrics = AsyncSlidingWindowMetrics(redis_fake)
        now = 1_700_000_100_000

        samples = [
            (200, True, 10, now - 5000),
            (200, True, 20, now - 4000),
            (200, True, 30, now - 3000),
            (502, False, 200, now - 2000),
        ]
        for code, ok, lat, ts in samples:
            await metrics.record_sample("ep-1", code, ok, lat, timestamp_ms=ts)

        stats = await metrics.get_window_stats("ep-1", lookback_seconds=60, now_ms=now)
        self.assertEqual(stats.total_count, 4)
        self.assertEqual(stats.success_count, 3)
        self.assertEqual(stats.error_count, 1)
        self.assertEqual(stats.error_rate, 0.25)
        self.assertEqual(stats.avg_latency_ms, 65.0)
        self.assertEqual(stats.min_latency_ms, 10)
        self.assertEqual(stats.max_latency_ms, 200)
        self.assertEqual(stats.p50_latency_ms, 20.0)
        self.assertEqual(stats.p95_latency_ms, 200.0)

        recent = await metrics.get_recent_latencies("ep-1", limit=2)
        self.assertEqual(recent, [200, 30])

    async def test_distributed_rate_limiter_enforces_limit_and_falls_back(self) -> None:
        redis_fake = FakeAsyncRedis()
        limiter = AsyncDistributedRateLimiter(redis_fake)

        d1 = await limiter.check_limit("mcp_tools", "proj-1", max_requests=2, window_seconds=60, now_ms=1_000_000)
        d2 = await limiter.check_limit("mcp_tools", "proj-1", max_requests=2, window_seconds=60, now_ms=1_001_000)
        d3 = await limiter.check_limit("mcp_tools", "proj-1", max_requests=2, window_seconds=60, now_ms=1_002_000)

        self.assertTrue(d1.allowed)
        self.assertEqual(d1.remaining, 1)
        self.assertTrue(d2.allowed)
        self.assertEqual(d2.remaining, 0)
        self.assertFalse(d3.allowed)
        self.assertEqual(d3.current_count, 2)

        # Slide window forward past 60s
        d4 = await limiter.check_limit("mcp_tools", "proj-1", max_requests=2, window_seconds=60, now_ms=1_065_000)
        self.assertTrue(d4.allowed)

        # Graceful fallback on Redis error
        redis_fake.fail_eval = True
        d_fallback = await limiter.check_limit("mcp_tools", "proj-1", max_requests=2, window_seconds=60)
        self.assertTrue(d_fallback.allowed)
        self.assertTrue(d_fallback.degraded_fallback)

    async def test_response_cache_hit_miss_ttl_and_invalidation(self) -> None:
        redis_fake = FakeAsyncRedis()
        cache = AsyncResponseCache(redis_fake)
        loads = 0

        async def loader() -> dict[str, str]:
            nonlocal loads
            loads += 1
            return {"summary": "healthy"}

        val1, hit1 = await cache.get_or_set("rca", "inc-1", {"v": 1}, loader, ttl_seconds=120, jitter_fraction=0.1)
        val2, hit2 = await cache.get_or_set("rca", "inc-1", {"v": 1}, loader, ttl_seconds=120, jitter_fraction=0.1)

        self.assertFalse(hit1)
        self.assertTrue(hit2)
        self.assertEqual(loads, 1)
        self.assertEqual(val1, val2)

        key = CacheKeyHasher.build_key("rca", "inc-1", {"v": 1})
        _, stored_ttl = redis_fake.kv[key]
        self.assertIsNotNone(stored_ttl)
        self.assertGreaterEqual(stored_ttl, 108)
        self.assertLessEqual(stored_ttl, 132)

        deleted = await cache.invalidate(key)
        self.assertEqual(deleted, 1)
        self.assertIsNone(await cache.get(key))


if __name__ == "__main__":
    unittest.main()
