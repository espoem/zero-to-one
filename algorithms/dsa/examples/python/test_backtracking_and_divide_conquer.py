"""Tests for Module 09 Python equivalents."""

import math
from collections.abc import Sequence

import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

from lib.backtracking_and_divide_conquer import (
    closest_pair_distance,
    karatsuba_multiply,
    total_n_queens,
)

Point = tuple[float, float]


@pytest.mark.parametrize(
    ("n", "expected"),
    [(0, 1), (1, 1), (2, 0), (3, 0), (4, 2), (5, 10), (8, 92)],
)
def test_total_n_queens_known_counts(n: int, expected: int) -> None:
    assert total_n_queens(n) == expected


def test_total_n_queens_rejects_negative_size() -> None:
    with pytest.raises(ValueError):
        total_n_queens(-1)


@pytest.mark.parametrize(
    ("x", "y"),
    [
        (0, 0),
        (9, 9),
        (10, 10),
        (12345678901234567890, 98765432109876543210),
        (-7, 13),
        (13, -7),
        (-12345678901234567890, -98765432109876543210),
        (10**30, 10**30),
        (1, 10**50),
    ],
)
def test_karatsuba_multiply_deterministic(x: int, y: int) -> None:
    assert karatsuba_multiply(x, y) == x * y


@given(
    st.integers(min_value=-(10**30), max_value=10**30),
    st.integers(min_value=-(10**30), max_value=10**30),
)
@settings(max_examples=80, derandomize=True)
def test_karatsuba_multiply_matches_builtin_property(x: int, y: int) -> None:
    assert karatsuba_multiply(x, y) == x * y


def test_closest_pair_distance_deterministic() -> None:
    points: list[Point] = [(0.0, 0.0), (5.0, 1.0), (2.0, 2.0), (2.1, 2.1), (9.0, 9.0)]
    assert abs(closest_pair_distance(points) - math.hypot(0.1, 0.1)) < 1e-12
    assert closest_pair_distance([(0.0, 0.0)]) == math.inf
    assert closest_pair_distance([]) == math.inf
    assert closest_pair_distance([(0.0, 0.0), (3.0, 4.0)]) == 5.0
    assert closest_pair_distance([(1.0, 1.0), (1.0, 1.0), (9.0, 9.0)]) == 0.0
    assert closest_pair_distance([(0.0, 0.0), (0.0, 2.0), (0.0, 5.0)]) == 2.0


def _brute_closest(points: Sequence[Point]) -> float:
    best = math.inf
    for i in range(len(points)):
        for j in range(i + 1, len(points)):
            best = min(best, math.hypot(points[i][0] - points[j][0], points[i][1] - points[j][1]))
    return best


@given(
    st.lists(
        st.tuples(
            st.integers(min_value=-50, max_value=50), st.integers(min_value=-50, max_value=50)
        ),
        min_size=0,
        max_size=24,
    )
)
@settings(max_examples=100, derandomize=True)
def test_closest_pair_distance_matches_brute_force_property(pts: list[tuple[int, int]]) -> None:
    points = [(float(x), float(y)) for x, y in pts]
    actual = closest_pair_distance(points)
    expected = _brute_closest(points)
    if len(points) < 2:
        assert actual == math.inf == expected
    else:
        assert abs(actual - expected) < 1e-9
