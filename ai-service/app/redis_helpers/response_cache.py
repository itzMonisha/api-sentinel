from __future__ import annotations

import json
import random
from typing import Any, Awaitable, Callable, Optional, TypeVar

from pydantic import BaseModel

from app.redis_helpers.cache_keys import CacheKeyHasher

T = TypeVar("T")


class AsyncResponseCache:
    """Async Redis response cache with SHA-256 key hashing and jittered TTLs."""

    def __init__(self, redis_client: Any) -> None:
        self._redis = redis_client

    @staticmethod
    def apply_ttl_jitter(base_ttl_seconds: int, jitter_fraction: float = 0.10) -> int:
        base = max(1, int(base_ttl_seconds))
        if jitter_fraction <= 0.0:
            return base
        clamped = min(0.5, jitter_fraction)
        delta = max(1, round(base * clamped))
        offset = random.randint(-delta, delta)
        return max(1, base + offset)

    async def get(self, key: str) -> Optional[Any]:
        raw = await self._redis.get(key)
        if raw is None:
            return None
        text = raw.decode("utf-8") if isinstance(raw, bytes) else str(raw)
        return json.loads(text)

    async def set(
        self,
        key: str,
        value: Any,
        ttl_seconds: int = 300,
        jitter_fraction: float = 0.10,
    ) -> None:
        if value is None or ttl_seconds <= 0:
            return
        serialized = (
            value.model_dump_json()
            if isinstance(value, BaseModel)
            else json.dumps(value, default=str)
        )
        effective_ttl = self.apply_ttl_jitter(ttl_seconds, jitter_fraction)
        await self._redis.set(key, serialized, ex=effective_ttl)

    async def get_or_set(
        self,
        namespace: str,
        scope: str,
        params: Any,
        loader: Callable[[], Awaitable[T]],
        ttl_seconds: int = 300,
        jitter_fraction: float = 0.10,
    ) -> tuple[T, bool]:
        """Returns (payload, cache_hit)."""
        key = CacheKeyHasher.build_key(namespace, scope, params)
        cached = await self.get(key)
        if cached is not None:
            return cached, True
        loaded = await loader()
        if loaded is not None:
            await self.set(key, loaded, ttl_seconds=ttl_seconds, jitter_fraction=jitter_fraction)
        return loaded, False

    async def invalidate(self, key: str) -> int:
        return int(await self._redis.delete(key))
