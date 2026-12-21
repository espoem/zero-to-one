"""Cache write policies, single-flight coalescing, and wait-for cycle detection (Modules 05/09)."""

from __future__ import annotations

import asyncio
from collections.abc import Awaitable, Callable
from typing import Generic, Literal, TypeVar

V = TypeVar("V")


class BoundedPolicyCache(Generic[V]):
    """Bounded LRU cache with write-through or write-around write policies."""

    def __init__(
        self,
        capacity: int,
        db: dict[str, V],
        policy: Literal["write-through", "write-around"],
    ) -> None:
        self._entries: dict[str, V] = {}
        self._capacity = capacity
        self._db = db
        self.policy = policy
        self.db_reads = 0
        self.db_writes = 0
        self.cache_hits = 0
        self.cache_misses = 0

    @property
    def size(self) -> int:
        return len(self._entries)

    def has(self, key: str) -> bool:
        return key in self._entries

    def peek(self, key: str) -> V | None:
        return self._entries.get(key)

    def _touch(self, key: str, value: V) -> None:
        if key in self._entries:
            del self._entries[key]
        self._entries[key] = value
        if len(self._entries) > self._capacity:
            oldest = next(iter(self._entries), None)
            if oldest is not None:
                del self._entries[oldest]

    def read(self, key: str) -> V | None:
        if key in self._entries:
            self.cache_hits += 1
            value = self._entries[key]
            self._touch(key, value)
            return value
        self.cache_misses += 1
        self.db_reads += 1
        from_db = self._db.get(key)
        if key in self._db:
            self._touch(key, self._db[key])
        return from_db

    def write(self, key: str, value: V) -> None:
        self.db_writes += 1
        self._db[key] = value
        if self.policy == "write-through":
            self._touch(key, value)
        else:
            self._entries.pop(key, None)


class SingleFlightCache(Generic[V]):
    """Request coalescer collapsing concurrent cache misses per key into one load."""

    def __init__(self) -> None:
        self._store: dict[str, V] = {}
        self._inflight: dict[str, asyncio.Task[V]] = {}
        self.db_loads = 0

    async def get(self, key: str, loader: Callable[[str], Awaitable[V]]) -> V:
        if key in self._store:
            return self._store[key]

        pending = self._inflight.get(key)
        if pending is None:

            async def load() -> V:
                self.db_loads += 1
                try:
                    value = await loader(key)
                    self._store[key] = value
                    return value
                finally:
                    self._inflight.pop(key, None)

            pending = asyncio.create_task(load())
            self._inflight[key] = pending

        return await asyncio.shield(pending)


class WaitForLockManager:
    """Exclusive lock manager with a directed wait-for graph and DFS cycle detection."""

    def __init__(self) -> None:
        self._holders: dict[str, str] = {}
        self._waiting_for: dict[str, dict[str, None]] = {}

    def acquire(self, txn: str, resource: str) -> bool:
        owner = self._holders.get(resource)
        if owner is None or owner == txn:
            self._holders[resource] = txn
            return True
        edges = self._waiting_for.setdefault(txn, {})
        edges[owner] = None
        return False

    def abort(self, txn: str) -> None:
        for resource, owner in list(self._holders.items()):
            if owner == txn:
                del self._holders[resource]
        self._waiting_for.pop(txn, None)
        for edges in self._waiting_for.values():
            edges.pop(txn, None)

    def detect_cycle(self) -> list[str] | None:
        state: dict[str, Literal["visiting", "visited"]] = {}
        stack: list[str] = []

        def dfs(node: str) -> list[str] | None:
            state[node] = "visiting"
            stack.append(node)
            for nxt in self._waiting_for.get(node, {}):
                next_state = state.get(nxt)
                if next_state == "visiting":
                    cycle_start = stack.index(nxt)
                    return [*stack[cycle_start:], nxt]
                if next_state is None:
                    cycle = dfs(nxt)
                    if cycle is not None:
                        return cycle
            stack.pop()
            state[node] = "visited"
            return None

        for node in list(self._waiting_for):
            if node not in state:
                cycle = dfs(node)
                if cycle is not None:
                    return cycle
        return None
