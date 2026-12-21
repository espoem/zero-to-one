"""Tests for models and asymptotics markers."""

from bisect import bisect_left

from hypothesis import given, settings
from hypothesis import strategies as st

from lib.models_and_asymptotics import lower_bound, lowerBound


def test_lower_bound_matches_duplicate_and_boundary_cases() -> None:
    sorted_values = [10, 20, 20, 20, 30, 40, 50]
    assert lower_bound(sorted_values, 5) == 0
    assert lower_bound(sorted_values, 20) == 1
    assert lower_bound(sorted_values, 25) == 4
    assert lower_bound(sorted_values, 50) == 6
    assert lower_bound(sorted_values, 60) == 7
    assert lower_bound([], 1) == 0
    assert lower_bound([-2], -2) == 0
    assert lower_bound([-2], -3) == 0
    assert lower_bound([-2], -1) == 1
    assert lowerBound is lower_bound


@settings(deadline=None, max_examples=200, database=None)
@given(
    st.lists(st.integers(min_value=-1000, max_value=1000), max_size=60),
    st.integers(min_value=-1000, max_value=1000),
)
def test_lower_bound_property_invariants_and_bisect_oracle(raw: list[int], target: int) -> None:
    values = sorted(raw)
    snapshot = list(values)
    index = lower_bound(values, target)
    assert values == snapshot
    assert 0 <= index <= len(values)
    assert all(values[i] < target for i in range(index))
    if index < len(values):
        assert values[index] >= target
    assert index == bisect_left(values, target)


def test_lower_bound_negative_large_integers_avoid_midpoint_overflow() -> None:
    values = [10**30, 10**30 + 1, 10**30 + 2]
    assert lower_bound(values, 10**30) == 0
    assert lower_bound(values, 10**30 + 1) == 1
    assert lower_bound(values, 10**30 + 3) == 3
