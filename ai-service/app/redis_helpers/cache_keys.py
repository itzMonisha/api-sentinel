from __future__ import annotations

import hashlib
import json
import re
from typing import Any

_SEGMENT_RE = re.compile(r"[^a-z0-9._-]")


class CacheKeyHasher:
    """Deterministic SHA-256 cache-key builder with canonical JSON ordering."""

    PREFIX = "sentinel:cache"
    HASH_HEX_LENGTH = 32

    @classmethod
    def sanitize_segment(cls, value: str | None) -> str:
        if not value or not value.strip():
            return "default"
        return _SEGMENT_RE.sub("_", value.strip().lower())

    @classmethod
    def canonicalize(cls, payload: Any) -> str:
        if payload is None:
            return "null"
        if isinstance(payload, str):
            return payload
        return json.dumps(payload, sort_keys=True, separators=(",", ":"), default=str)

    @classmethod
    def sha256_hex(cls, raw: str) -> str:
        return hashlib.sha256(raw.encode("utf-8")).hexdigest()

    @classmethod
    def hash_payload(cls, payload: Any) -> str:
        canonical = cls.canonicalize(payload)
        return cls.sha256_hex(canonical)[: cls.HASH_HEX_LENGTH]

    @classmethod
    def build_key(cls, namespace: str, scope: str, params: Any = None) -> str:
        ns = cls.sanitize_segment(namespace)
        sc = cls.sanitize_segment(scope)
        digest = cls.hash_payload(params)
        return f"{cls.PREFIX}:{ns}:{sc}:{digest}"
