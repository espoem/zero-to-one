"""Tests for percentiles from buckets."""

from bisect import bisect_left
from math import ceil

from hypothesis import given
from hypothesis import strategies as st

from lib.quantile import histogram, quantile

BOUNDS = [5, 10, 25, 50, 100]
times = st.lists(st.integers(1, 150), min_size=1, max_size=60)


@given(times, st.integers(1, 100))
def test_the_estimate_is_in_the_same_bucket_as_the_exact_value(
    values: list[int], percent: int
) -> None:
    exact = sorted(values)[ceil(percent * len(values) / 100) - 1]
    estimate = quantile(BOUNDS, histogram(BOUNDS, values), percent)
    assert estimate is not None
    if exact > 100:
        assert estimate == 100
    else:
        assert bisect_left(BOUNDS, estimate) == bisect_left(BOUNDS, exact)


@given(times, times)
def test_the_counts_of_two_processes_can_be_added(one: list[int], two: list[int]) -> None:
    both = zip(histogram(BOUNDS, one), histogram(BOUNDS, two), strict=True)
    assert [a + b for a, b in both] == histogram(BOUNDS, one + two)


def test_the_average_of_two_percentiles_is_wrong() -> None:
    def p95(values: list[int]) -> float:
        return quantile(BOUNDS, histogram(BOUNDS, values), 95) or 0

    quick, slow = [4] * 990, [100] * 10
    assert (p95(quick) + p95(slow)) / 2 > 50
    assert p95(quick + slow) <= 5
    assert quantile(BOUNDS, histogram(BOUNDS, []), 95) is None
