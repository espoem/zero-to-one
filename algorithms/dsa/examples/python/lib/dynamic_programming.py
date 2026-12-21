"""Module 10: dynamic programming Python equivalents.

Mirrors the requested markers of ``examples/lib/dynamic-programming.ts``:
0/1 knapsack, patience-sorting LIS, and Held-Karp bitmask TSP.
"""

import math
from collections.abc import Sequence


def knapsack01(weights: Sequence[int], values: Sequence[int], capacity: int) -> int:
    """Solve 0/1 knapsack with a reverse 1-D DP loop."""
    if capacity < 0:
        raise ValueError("capacity must be non-negative")
    if len(weights) != len(values):
        raise ValueError("weights and values must have equal length")

    dp = [0] * (capacity + 1)
    for weight, value in zip(weights, values, strict=True):
        for cap in range(capacity, weight - 1, -1):
            candidate = dp[cap - weight] + value
            if candidate > dp[cap]:
                dp[cap] = candidate
    return dp[capacity]


def length_of_lis(nums: Sequence[int]) -> int:
    """Return the length of the longest strictly increasing subsequence.

    Invariant: ``tails[i]`` stores the minimal tail of an increasing
    subsequence of length ``i + 1``.
    """
    tails: list[int] = []
    for x in nums:
        lo = 0
        hi = len(tails)
        while lo < hi:
            mid = lo + ((hi - lo) >> 1)
            if tails[mid] >= x:
                hi = mid
            else:
                lo = mid + 1
        if lo == len(tails):
            tails.append(x)
        else:
            tails[lo] = x
    return len(tails)


def tsp_held_karp(dist: Sequence[Sequence[float]]) -> float:
    """Return the minimum TSP tour cost starting and ending at vertex 0."""
    n = len(dist)
    if any(len(row) != n for row in dist):
        raise ValueError("distance matrix must be square")
    if n <= 1:
        return 0.0

    num_states = 1 << n
    full_mask = num_states - 1
    memo: dict[tuple[int, int], float] = {}

    def solve(mask: int, u: int) -> float:
        if mask == full_mask:
            return float(dist[u][0])
        key = (mask, u)
        cached = memo.get(key)
        if cached is not None:
            return cached

        min_cost = math.inf
        for v in range(n):
            if mask & (1 << v) == 0:
                cost = float(dist[u][v]) + solve(mask | (1 << v), v)
                if cost < min_cost:
                    min_cost = cost
        memo[key] = min_cost
        return min_cost

    return solve(1, 0)
