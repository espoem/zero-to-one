"""Tests for Module 03 algorithm markers: VECTOR_CLOCK_COMPARE and FENCED_WRITE."""

from __future__ import annotations

from hypothesis import given, settings
from hypothesis import strategies as st

from lib.clocks_and_fencing import (
    CausalRelation,
    FencedStorage,
    LamportClock,
    VectorClock,
    WriteResult,
)


def _oracle_compare(v1: list[int], v2: list[int]) -> CausalRelation:
    has_less = False
    has_greater = False
    for i in range(len(v1)):
        a = v1[i]
        b = v2[i] if i < len(v2) else 0
        if a < b:
            has_less = True
        if a > b:
            has_greater = True
    if not has_less and not has_greater:
        return "EQUAL"
    if has_less and not has_greater:
        return "LESS"
    if has_greater and not has_less:
        return "GREATER"
    return "CONCURRENT"


def test_vector_clock_causal_and_concurrent_example() -> None:
    p0 = VectorClock(0, 3)
    p1 = VectorClock(1, 3)
    p2 = VectorClock(2, 3)

    p0.tick()
    p1.update(p0.vector)
    p2.tick()

    assert p0.vector == [1, 0, 0]
    assert p1.vector == [1, 1, 0]
    assert p2.vector == [0, 0, 1]
    assert VectorClock.compare(p0.vector, p1.vector) == "LESS"
    assert VectorClock.compare(p1.vector, p0.vector) == "GREATER"
    assert VectorClock.compare(p1.vector, p2.vector) == "CONCURRENT"
    assert VectorClock.compare(p0.vector, p2.vector) == "CONCURRENT"
    assert VectorClock.compare(p0.vector, p0.vector) == "EQUAL"


def test_vector_clock_edges() -> None:
    c = VectorClock(1, 3)
    c.update([5])  # missing entries treated as 0, own coordinate increments
    assert c.vector == [5, 1, 0]
    c.update([1, 2])  # shorter received vector fills missing with 0
    assert c.vector == [5, 3, 0]
    assert VectorClock.compare([], []) == "EQUAL"
    assert VectorClock.compare([1], [1, 2]) == "EQUAL"  # ignores extra v2 entries
    assert VectorClock.compare([1, 2], [1]) == "GREATER"
    assert VectorClock.compare([1, 0], [1]) == "EQUAL"


def test_lamport_clock_preserves_causality() -> None:
    c1 = LamportClock()
    c2 = LamportClock()
    t1 = c1.tick()
    t2 = c2.update(t1)
    assert t1 == 1
    assert t2 == 2
    assert c1.get_time() == 1
    assert c2.get_time() == 2
    assert c2.update(0) == 3
    assert c2.update(10) == 11


@given(
    node_id=st.integers(0, 4),
    num_nodes=st.integers(1, 5),
    received=st.lists(st.integers(0, 20), min_size=1, max_size=8),
)
@settings(max_examples=100, deadline=None)
def test_vector_clock_update_property(node_id: int, num_nodes: int, received: list[int]) -> None:
    if node_id >= num_nodes:
        return
    clock = VectorClock(node_id, num_nodes)
    for _ in range(3):
        clock.tick()
    before = list(clock.vector)
    clock.update(received)
    for i in range(num_nodes):
        expected = max(before[i], received[i] if i < len(received) else 0)
        if i == node_id:
            expected += 1
        assert clock.vector[i] == expected


@given(
    v1=st.lists(st.integers(0, 5), min_size=1, max_size=5),
    v2=st.lists(st.integers(0, 5), min_size=1, max_size=5),
)
@settings(max_examples=200, deadline=None)
def test_vector_clock_compare_property(v1: list[int], v2: list[int]) -> None:
    assert VectorClock.compare(v1, v2) == _oracle_compare(v1, v2)
    if len(v1) == len(v2):
        inverse: dict[CausalRelation, CausalRelation] = {
            "LESS": "GREATER",
            "GREATER": "LESS",
            "EQUAL": "EQUAL",
            "CONCURRENT": "CONCURRENT",
        }
        assert VectorClock.compare(v2, v1) == inverse[VectorClock.compare(v1, v2)]


def test_fenced_storage_rejects_stale_paused_holder() -> None:
    storage = FencedStorage()
    res2 = storage.write(34, "Client 2 Write")
    assert res2 == WriteResult(success=True)
    assert storage.read() == "Client 2 Write"

    res1 = storage.write(33, "Client 1 Stale Overwrite")
    assert res1.success is False
    assert res1.error is not None and "expired" in res1.error
    assert storage.read() == "Client 2 Write"


def test_fenced_storage_edges() -> None:
    storage = FencedStorage()
    assert storage.write(0, "zero") == WriteResult(success=True)
    # Equal token accepted (strict-inequality fence).
    assert storage.write(0, "zero-retry") == WriteResult(success=True)
    assert storage.read() == "zero-retry"
    assert storage.write(-1, "negative").success is False
    assert storage.write(5, "five").success is True
    assert storage.write(4, "four").success is False
    assert storage.read() == "five"
    assert storage.write(10, "ten").success is True
    assert storage.read() == "ten"


@given(
    writes=st.lists(
        st.tuples(st.integers(-3, 12), st.text(min_size=1, max_size=6)),
        max_size=30,
    )
)
@settings(max_examples=150, deadline=None)
def test_fenced_storage_property(writes: list[tuple[int, str]]) -> None:
    storage = FencedStorage()
    highest = 0
    data: str | None = None
    for token, value in writes:
        result = storage.write(token, value)
        if token < highest:
            assert result.success is False
            assert result.error is not None
            assert "expired" in result.error
            assert str(highest) in result.error
        else:
            assert result == WriteResult(success=True)
            highest = token
            data = value
        assert storage.read() == data
        # Highest token accepted is non-decreasing; stale rejections never mutate.
        assert storage.write(highest, data if data is not None else "sentinel").success is True
        if data is None:
            data = "sentinel"
