"""Tests for Module 11 Python equivalents."""

from collections.abc import Sequence

import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

from lib.greedy_algorithms import (
    Interval,
    can_complete_circuit,
    max_non_overlapping_intervals,
)


def test_max_non_overlapping_intervals_clrs_example() -> None:
    intervals = [
        Interval(1, 4),
        Interval(3, 5),
        Interval(0, 6),
        Interval(5, 7),
        Interval(3, 9),
        Interval(5, 9),
        Interval(6, 10),
        Interval(8, 11),
        Interval(8, 12),
        Interval(2, 14),
        Interval(12, 16),
    ]
    original = list(intervals)
    selected = max_non_overlapping_intervals(intervals)
    assert len(selected) == 4
    assert intervals == original
    for i in range(1, len(selected)):
        assert selected[i].start >= selected[i - 1].end
    assert max_non_overlapping_intervals([]) == []
    assert max_non_overlapping_intervals([Interval(2, 5)]) == [Interval(2, 5)]


def _brute_max_non_overlapping(intervals: Sequence[Interval]) -> int:
    n = len(intervals)
    best = 0
    for mask in range(1 << n):
        subset = [intervals[i] for i in range(n) if mask & (1 << i)]
        ordered = sorted(subset, key=lambda interval: (interval.start, interval.end))
        feasible = all(ordered[i].start >= ordered[i - 1].end for i in range(1, len(ordered)))
        if feasible:
            best = max(best, len(ordered))
    return best


@given(
    st.lists(
        st.tuples(st.integers(min_value=0, max_value=20), st.integers(min_value=0, max_value=20)),
        min_size=0,
        max_size=8,
    )
)
@settings(max_examples=80, derandomize=True)
def test_max_non_overlapping_matches_brute_force_property(
    raw: list[tuple[int, int]],
) -> None:
    intervals = [Interval(min(start, end), max(start, end)) for start, end in raw]
    selected = max_non_overlapping_intervals(intervals)
    assert len(selected) == _brute_max_non_overlapping(intervals)
    for i in range(1, len(selected)):
        assert selected[i].start >= selected[i - 1].end
    assert all(interval in intervals for interval in selected)


def test_can_complete_circuit_deterministic() -> None:
    assert can_complete_circuit([1, 2, 3, 4, 5], [3, 4, 5, 1, 2]) == 3
    assert can_complete_circuit([2, 3, 4], [3, 4, 3]) == -1
    assert can_complete_circuit([5], [4]) == 0
    assert can_complete_circuit([4], [5]) == -1
    assert can_complete_circuit([], []) == 0


def test_can_complete_circuit_rejects_mismatched_lengths() -> None:
    with pytest.raises(ValueError, match="equal length"):
        can_complete_circuit([1, 2], [1])


def _brute_valid_starts(gas: Sequence[int], cost: Sequence[int]) -> list[int]:
    n = len(gas)
    if n == 0:
        return []
    valid: list[int] = []
    for start in range(n):
        tank = 0
        ok = True
        for step in range(n):
            idx = (start + step) % n
            tank += gas[idx] - cost[idx]
            if tank < 0:
                ok = False
                break
        if ok:
            valid.append(start)
    return valid


@given(
    st.integers(min_value=1, max_value=8),
    st.lists(st.integers(min_value=0, max_value=10), min_size=8, max_size=8),
    st.lists(st.integers(min_value=0, max_value=10), min_size=8, max_size=8),
)
@settings(max_examples=100, derandomize=True)
def test_can_complete_circuit_matches_brute_force_property(
    n: int, gas_raw: list[int], cost_raw: list[int]
) -> None:
    gas = gas_raw[:n]
    cost = cost_raw[:n]
    actual = can_complete_circuit(gas, cost)
    valid_starts = _brute_valid_starts(gas, cost)
    if sum(gas) < sum(cost):
        assert actual == -1
        assert valid_starts == []
    else:
        assert actual in valid_starts
