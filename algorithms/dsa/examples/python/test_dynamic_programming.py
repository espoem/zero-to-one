"""Tests for Module 10 Python equivalents."""

import itertools
import math
from collections.abc import Sequence

import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

from lib.dynamic_programming import (
    knapsack01,
    length_of_lis,
    tsp_held_karp,
)


def _brute_knapsack01(weights: Sequence[int], values: Sequence[int], capacity: int) -> int:
    best = 0
    n = len(weights)
    for mask in range(1 << n):
        total_weight = 0
        total_value = 0
        for i in range(n):
            if mask & (1 << i):
                total_weight += weights[i]
                total_value += values[i]
        if total_weight <= capacity:
            best = max(best, total_value)
    return best


def test_knapsack01_deterministic() -> None:
    assert knapsack01([2, 3, 4], [3, 4, 5], 5) == 7
    assert knapsack01([2], [3], 6) == 3
    assert knapsack01([], [], 10) == 0
    assert knapsack01([5], [10], 4) == 0
    assert knapsack01([1, 2, 3], [10, 15, 40], 6) == 65


def test_knapsack01_rejects_invalid_inputs() -> None:
    with pytest.raises(ValueError, match="non-negative"):
        knapsack01([1], [1], -1)
    with pytest.raises(ValueError, match="equal length"):
        knapsack01([1, 2], [1], 3)


@given(
    st.lists(
        st.tuples(st.integers(min_value=0, max_value=8), st.integers(min_value=0, max_value=20)),
        min_size=0,
        max_size=8,
    ),
    st.integers(min_value=0, max_value=30),
)
@settings(max_examples=100, derandomize=True)
def test_knapsack01_matches_brute_force_property(
    items: list[tuple[int, int]], capacity: int
) -> None:
    weights = [weight for weight, _ in items]
    values = [value for _, value in items]
    assert knapsack01(weights, values, capacity) == _brute_knapsack01(weights, values, capacity)


def _naive_lis(nums: Sequence[int]) -> int:
    if not nums:
        return 0
    dp = [1] * len(nums)
    for i in range(len(nums)):
        for j in range(i):
            if nums[j] < nums[i]:
                dp[i] = max(dp[i], dp[j] + 1)
    return max(dp)


def test_length_of_lis_deterministic() -> None:
    assert length_of_lis([10, 9, 2, 5, 3, 7, 101, 18]) == 4
    assert length_of_lis([0, 1, 0, 3, 2, 3]) == 4
    assert length_of_lis([7, 7, 7, 7]) == 1
    assert length_of_lis([]) == 0
    assert length_of_lis([-5, -4, -3]) == 3
    assert length_of_lis([3, 2, 1]) == 1


@given(st.lists(st.integers(min_value=-100, max_value=100), min_size=0, max_size=50))
@settings(max_examples=100, derandomize=True)
def test_length_of_lis_matches_naive_oracle_property(nums: list[int]) -> None:
    assert length_of_lis(nums) == _naive_lis(nums)


def _brute_tsp(dist: Sequence[Sequence[float]]) -> float:
    n = len(dist)
    if n <= 1:
        return 0.0
    best = math.inf
    for perm in itertools.permutations(range(1, n)):
        cost = float(dist[0][perm[0]])
        for i in range(len(perm) - 1):
            cost += float(dist[perm[i]][perm[i + 1]])
        cost += float(dist[perm[-1]][0])
        best = min(best, cost)
    return best


def test_tsp_held_karp_deterministic() -> None:
    dist = [
        [0, 10, 15, 20],
        [10, 0, 35, 25],
        [15, 35, 0, 30],
        [20, 25, 30, 0],
    ]
    assert tsp_held_karp(dist) == 80
    assert tsp_held_karp([]) == 0
    assert tsp_held_karp([[0]]) == 0
    assert tsp_held_karp([[0, 3], [4, 0]]) == 7


def test_tsp_held_karp_rejects_non_square_matrix() -> None:
    with pytest.raises(ValueError, match="square"):
        tsp_held_karp([[0, 1], [1]])


@given(
    st.integers(min_value=0, max_value=5),
    st.lists(st.integers(min_value=0, max_value=20), min_size=25, max_size=25),
)
@settings(max_examples=60, derandomize=True)
def test_tsp_held_karp_matches_brute_force_property(n: int, flat: list[int]) -> None:
    dist = [[0 for _ in range(n)] for _ in range(n)]
    for i in range(n):
        for j in range(n):
            if i != j:
                dist[i][j] = flat[i * n + j]
    assert tsp_held_karp(dist) == _brute_tsp(dist)
