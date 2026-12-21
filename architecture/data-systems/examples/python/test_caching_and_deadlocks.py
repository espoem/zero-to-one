"""Tests for caching policies, single-flight, and wait-for cycle detection."""

import asyncio
import string
from dataclasses import dataclass
from typing import Literal

from hypothesis import given, settings
from hypothesis import strategies as st

from lib.caching_and_deadlocks import (
    BoundedPolicyCache,
    SingleFlightCache,
    WaitForLockManager,
)


def test_write_around_avoids_cold_write_pollution() -> None:
    wt_db = {f"hot:{index}": f"v:hot:{index}" for index in range(4)}
    wa_db = {f"hot:{index}": f"v:hot:{index}" for index in range(4)}
    hot_keys = [f"hot:{index}" for index in range(4)]
    wt: BoundedPolicyCache[str] = BoundedPolicyCache(4, wt_db, "write-through")
    wa: BoundedPolicyCache[str] = BoundedPolicyCache(4, wa_db, "write-around")

    for key in hot_keys:
        assert wt.read(key) == f"v:{key}"
        assert wa.read(key) == f"v:{key}"
    wt.cache_hits = 0
    wt.cache_misses = 0
    wa.cache_hits = 0
    wa.cache_misses = 0

    for index in range(50):
        wt.write(f"cold:{index}", f"payload:{index}")
        wa.write(f"cold:{index}", f"payload:{index}")

    for key in hot_keys:
        assert wt.read(key) == f"v:{key}"
        assert wa.read(key) == f"v:{key}"
    assert wt.cache_misses == 4
    assert wa.cache_misses == 0
    assert wa.cache_hits == 4

    wa.write("item:99", "fresh")
    assert wa.read("item:99") == "fresh"
    assert wa.cache_misses == 1
    assert wa.read("item:99") == "fresh"
    assert wa.cache_hits == 5
    wa.write("item:99", "updated")
    assert wa.read("item:99") == "updated"
    assert wa.cache_misses == 2
    assert wa.size <= 4
    assert wa.has("item:99")
    assert wa.peek("item:99") == "updated"
    assert wa.peek("missing") is None


def test_single_flight_coalesces_and_clears_failures() -> None:
    async def scenario() -> None:
        cache: SingleFlightCache[str] = SingleFlightCache()

        async def slow_loader(key: str) -> str:
            await asyncio.sleep(0)
            return f"loaded:{key}"

        results = await asyncio.gather(*[cache.get("product:42", slow_loader) for _ in range(50)])
        assert cache.db_loads == 1
        assert results == ["loaded:product:42"] * 50

        a, b = await asyncio.gather(
            cache.get("k1", slow_loader),
            cache.get("k2", slow_loader),
        )
        assert (a, b) == ("loaded:k1", "loaded:k2")
        assert cache.db_loads == 3
        assert await cache.get("k1", slow_loader) == "loaded:k1"
        assert cache.db_loads == 3

        attempt = 0

        async def flaky_loader(_key: str) -> str:
            nonlocal attempt
            attempt += 1
            await asyncio.sleep(0)
            if attempt == 1:
                raise RuntimeError("transient_db_timeout")
            return "recovered"

        failures = await asyncio.gather(
            *[cache.get("flaky:1", flaky_loader) for _ in range(10)],
            return_exceptions=True,
        )
        assert all(isinstance(item, RuntimeError) for item in failures)
        assert cache.db_loads == 4
        assert attempt == 1
        assert await cache.get("flaky:1", flaky_loader) == "recovered"
        assert cache.db_loads == 5
        assert attempt == 2

    asyncio.run(scenario())


def test_wait_for_cycles_and_canonical_lock_ordering() -> None:
    lm2 = WaitForLockManager()
    assert lm2.acquire("T1", "row:A") is True
    assert lm2.acquire("T2", "row:B") is True
    assert lm2.acquire("T1", "row:A") is True
    assert lm2.acquire("T1", "row:B") is False
    assert lm2.detect_cycle() is None
    assert lm2.acquire("T2", "row:A") is False
    cycle2 = lm2.detect_cycle()
    assert cycle2 is not None
    assert cycle2[0] == cycle2[-1]
    assert "T1" in cycle2 and "T2" in cycle2

    lm2.abort("T2")
    assert lm2.detect_cycle() is None
    assert lm2.acquire("T1", "row:B") is True
    assert lm2.acquire("T2", "row:B") is False

    lm3 = WaitForLockManager()
    assert lm3.acquire("T1", "r1") is True
    assert lm3.acquire("T2", "r2") is True
    assert lm3.acquire("T3", "r3") is True
    assert lm3.acquire("T1", "r2") is False
    assert lm3.acquire("T2", "r3") is False
    assert lm3.acquire("T3", "r1") is False
    assert lm3.detect_cycle() == ["T1", "T2", "T3", "T1"]

    lm_ordered = WaitForLockManager()

    @dataclass
    class _Queue:
        txn: str
        keys: list[str]
        idx: int = 0
        done: bool = False

    queues = [
        _Queue(txn="T1", keys=sorted(["row:B", "row:A"])),
        _Queue(txn="T2", keys=sorted(["row:A", "row:B"])),
        _Queue(txn="T3", keys=sorted(["row:C", "row:B"])),
    ]
    rounds = 0
    while any(not queue.done for queue in queues):
        rounds += 1
        assert rounds <= 20
        for queue in queues:
            if queue.done:
                continue
            next_key = queue.keys[queue.idx]
            acquired = lm_ordered.acquire(queue.txn, next_key)
            assert lm_ordered.detect_cycle() is None
            if acquired:
                queue.idx += 1
                if queue.idx == len(queue.keys):
                    lm_ordered.abort(queue.txn)
                    queue.done = True
    assert all(queue.done for queue in queues)
    assert lm_ordered.detect_cycle() is None


class _OracleCache:
    def __init__(self, capacity: int, db: dict[str, str], policy: str) -> None:
        self.capacity = capacity
        self.db = dict(db)
        self.policy = policy
        self.entries: dict[str, str] = {}
        self.db_reads = 0
        self.db_writes = 0
        self.cache_hits = 0
        self.cache_misses = 0

    def _touch(self, key: str, value: str) -> None:
        self.entries.pop(key, None)
        self.entries[key] = value
        if len(self.entries) > self.capacity:
            oldest = next(iter(self.entries))
            del self.entries[oldest]

    def read(self, key: str) -> str | None:
        if key in self.entries:
            self.cache_hits += 1
            value = self.entries[key]
            self._touch(key, value)
            return value
        self.cache_misses += 1
        self.db_reads += 1
        if key in self.db:
            self._touch(key, self.db[key])
            return self.db[key]
        return None

    def write(self, key: str, value: str) -> None:
        self.db_writes += 1
        self.db[key] = value
        if self.policy == "write-through":
            self._touch(key, value)
        else:
            self.entries.pop(key, None)


@settings(max_examples=80)
@given(
    capacity=st.integers(min_value=1, max_value=4),
    policy=st.sampled_from(["write-through", "write-around"]),
    initial_db=st.dictionaries(
        st.sampled_from(["a", "b", "c", "d"]),
        st.text(alphabet=string.ascii_uppercase, min_size=1, max_size=4),
        max_size=4,
    ),
    operations=st.lists(
        st.tuples(
            st.sampled_from(["read", "write"]),
            st.sampled_from(["a", "b", "c", "d"]),
            st.text(alphabet=string.ascii_uppercase, min_size=1, max_size=4),
        ),
        max_size=40,
    ),
)
def test_property_bounded_cache_matches_lru_oracle(
    capacity: int,
    policy: Literal["write-through", "write-around"],
    initial_db: dict[str, str],
    operations: list[tuple[str, str, str]],
) -> None:
    db = dict(initial_db)
    cache: BoundedPolicyCache[str] = BoundedPolicyCache(capacity, db, policy)
    oracle = _OracleCache(capacity, initial_db, policy)

    for action, key, value in operations:
        if action == "read":
            assert cache.read(key) == oracle.read(key)
        else:
            cache.write(key, value)
            oracle.write(key, value)

        assert cache.size == len(oracle.entries)
        assert cache.db_reads == oracle.db_reads
        assert cache.db_writes == oracle.db_writes
        assert cache.cache_hits == oracle.cache_hits
        assert cache.cache_misses == oracle.cache_misses
        for probe in ["a", "b", "c", "d"]:
            assert cache.has(probe) == (probe in oracle.entries)
            assert cache.peek(probe) == oracle.entries.get(probe)
        assert db == oracle.db


@settings(max_examples=30)
@given(keys=st.lists(st.sampled_from(["a", "b", "c", "d"]), min_size=1, max_size=20))
def test_property_single_flight_loads_each_distinct_key_once(keys: list[str]) -> None:
    async def scenario() -> None:
        cache: SingleFlightCache[str] = SingleFlightCache()
        load_counts: dict[str, int] = {}

        async def loader(key: str) -> str:
            load_counts[key] = load_counts.get(key, 0) + 1
            await asyncio.sleep(0)
            return f"value:{key}"

        results = await asyncio.gather(*[cache.get(key, loader) for key in keys])
        assert results == [f"value:{key}" for key in keys]
        assert cache.db_loads == len(set(keys))
        assert set(load_counts) == set(keys)
        assert all(count == 1 for count in load_counts.values())

        cached = await asyncio.gather(*[cache.get(key, loader) for key in keys])
        assert cached == results
        assert cache.db_loads == len(set(keys))

    asyncio.run(scenario())


def _naive_has_cycle(edges: set[tuple[int, int]]) -> bool:
    nodes = {node for edge in edges for node in edge}
    adjacency: dict[int, set[int]] = {node: set() for node in nodes}
    for source, target in edges:
        adjacency[source].add(target)

    def visit(node: int, path: set[int]) -> bool:
        if node in path:
            return True
        path.add(node)
        for nxt in adjacency[node]:
            if visit(nxt, path):
                return True
        path.remove(node)
        return False

    return any(visit(node, set()) for node in nodes)


@settings(max_examples=80)
@given(edges=st.lists(st.tuples(st.integers(0, 3), st.integers(0, 3)), max_size=8))
def test_property_wait_for_detection_matches_naive_cycle_oracle(
    edges: list[tuple[int, int]],
) -> None:
    lm = WaitForLockManager()
    graph: set[tuple[int, int]] = set()
    for index, (waiter, holder) in enumerate(edges):
        if waiter == holder:
            continue
        waiter_name = f"T{waiter}"
        holder_name = f"T{holder}"
        resource = f"r{index}"
        assert lm.acquire(holder_name, resource) is True
        assert lm.acquire(waiter_name, resource) is False
        graph.add((waiter, holder))

    cycle = lm.detect_cycle()
    expected = _naive_has_cycle(graph)
    assert (cycle is not None) is expected
    if cycle is not None:
        assert cycle[0] == cycle[-1]
        assert len(cycle) >= 3
        names = [name.lstrip("T") for name in cycle]
        for index in range(len(cycle) - 1):
            assert (int(names[index]), int(names[index + 1])) in graph
