"""XFetch probabilistic early cache expiration (architecture/data-systems Module 09)."""

from __future__ import annotations

import math
import random
from dataclasses import dataclass
from typing import Generic, TypeVar

T = TypeVar("T")


@dataclass
class CacheEntry(Generic[T]):
    value: T
    delta: int
    expiry_time: int


class XFetchCache(Generic[T]):
    """Cache that tracks recomputation duration for XFetch early refresh decisions."""

    def __init__(self) -> None:
        self._store: dict[str, CacheEntry[T]] = {}
        self.db_query_count = 0

    def get(self, key: str, now: int) -> CacheEntry[T] | None:
        return self._store.get(key)

    def set(self, key: str, value: T, ttl_ms: int, delta_ms: int, now: int) -> None:
        self._store[key] = CacheEntry(
            value=value,
            delta=delta_ms,
            expiry_time=now + ttl_ms,
        )

    def should_recompute(
        self,
        entry: CacheEntry[T],
        beta: float,
        now: int,
        random_val: float | None = None,
    ) -> bool:
        ttl_remaining = entry.expiry_time - now
        if ttl_remaining <= 0:
            return True

        rand = random.random() if random_val is None else random_val
        safe_rand = max(rand, 0.0001)
        early_window = -beta * entry.delta * math.log(safe_rand)
        return early_window > ttl_remaining

    def compute_value(self, key: str) -> str:
        self.db_query_count += 1
        return f"computed_value_for_{key}"
