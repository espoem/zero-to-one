"""Module 11: greedy algorithms Python equivalents.

Mirrors ``maxNonOverlappingIntervals`` and ``canCompleteCircuit`` from
``examples/lib/greedy-algorithms.ts``.
"""

from collections.abc import Sequence
from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class Interval:
    start: int
    end: int


def max_non_overlapping_intervals(intervals: Sequence[Interval]) -> list[Interval]:
    """Select the maximum set of mutually non-overlapping intervals.

    Greedy choice: earliest finishing time first. Input order is preserved.
    """
    if not intervals:
        return []
    sorted_intervals = sorted(intervals, key=lambda interval: interval.end)
    selected = [sorted_intervals[0]]
    last_end = sorted_intervals[0].end

    for interval in sorted_intervals[1:]:
        if interval.start >= last_end:
            selected.append(interval)
            last_end = interval.end
    return selected


def can_complete_circuit(gas: Sequence[int], cost: Sequence[int]) -> int:
    """Return the unique valid starting station index, or -1.

    Matches the TypeScript loop: equal-length empty inputs return 0 because
    totalGas >= totalCost holds vacuously and startIdx stays 0.
    """
    if len(gas) != len(cost):
        raise ValueError("gas and cost must have equal length")

    total_gas = 0
    total_cost = 0
    tank = 0
    start_idx = 0

    for i in range(len(gas)):
        total_gas += gas[i]
        total_cost += cost[i]
        tank += gas[i] - cost[i]
        if tank < 0:
            start_idx = i + 1
            tank = 0
    return start_idx if total_gas >= total_cost else -1
