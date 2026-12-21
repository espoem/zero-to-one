"""Modules 04-06 markers: elementary/3-way sorting, Kadane, sweep-line overlap,
Morris traversal, binary lifting, and Fenwick tree."""

import random
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from typing import Any, Protocol


@dataclass(frozen=True, slots=True)
class SortStats:
    comparisons: int
    swaps: int


@dataclass(frozen=True, slots=True)
class SortResult[T]:
    sorted: list[T]
    stats: SortStats

    @property
    def comparisons(self) -> int:
        return self.stats.comparisons

    @property
    def swaps(self) -> int:
        return self.stats.swaps


def bubble_sort_with_stats[T](
    items: Sequence[T],
    compare: Callable[[T, T], int],
) -> SortResult[T]:
    """Bubble sort with early exit, counting comparisons and adjacent swaps."""
    result = list(items)
    comparisons = 0
    swaps = 0
    for end in range(len(result) - 1, 0, -1):
        swapped = False
        for j in range(end):
            comparisons += 1
            if compare(result[j], result[j + 1]) > 0:
                result[j], result[j + 1] = result[j + 1], result[j]
                swaps += 1
                swapped = True
        if not swapped:
            break
    return SortResult(sorted=result, stats=SortStats(comparisons, swaps))


def selection_sort_with_stats[T](
    items: Sequence[T],
    compare: Callable[[T, T], int],
) -> SortResult[T]:
    """Selection sort counting comparisons and effective exchanges."""
    result = list(items)
    comparisons = 0
    swaps = 0
    for i in range(len(result) - 1):
        min_index = i
        for j in range(i + 1, len(result)):
            comparisons += 1
            if compare(result[j], result[min_index]) < 0:
                min_index = j
        if min_index != i:
            result[i], result[min_index] = result[min_index], result[i]
            swaps += 1
    return SortResult(sorted=result, stats=SortStats(comparisons, swaps))


class Orderable(Protocol):
    def __lt__(self, other: Any, /) -> bool: ...

    def __gt__(self, other: Any, /) -> bool: ...


def quick_sort_3_way[T: Orderable](
    items: list[T],
    low: int = 0,
    high: int | None = None,
    *,
    rng: random.Random | None = None,
) -> None:
    """Sort ``items[low..high]`` in place with randomized 3-way DNF partitioning.

    Elements equal to the pivot form a middle band that is excluded from both
    recursive partitions, giving linear time on inputs with few unique keys.
    An explicit stack avoids Python recursion-depth failures on deep splits.
    """
    if high is None:
        high = len(items) - 1
    if low >= high:
        return

    def next_pivot(lo: int, hi: int) -> int:
        if rng is None:
            return random.randrange(lo, hi + 1)
        return rng.randrange(lo, hi + 1)

    stack: list[tuple[int, int]] = [(low, high)]
    while stack:
        lo, hi = stack.pop()
        if lo >= hi:
            continue

        pivot_index = next_pivot(lo, hi)
        items[lo], items[pivot_index] = items[pivot_index], items[lo]
        pivot = items[lo]

        lt = lo
        i = lo + 1
        gt = hi
        while i <= gt:
            if items[i] < pivot:
                items[lt], items[i] = items[i], items[lt]
                lt += 1
                i += 1
            elif items[i] > pivot:
                items[i], items[gt] = items[gt], items[i]
                gt -= 1
            else:
                i += 1

        if lo < lt - 1:
            stack.append((lo, lt - 1))
        if gt + 1 < hi:
            stack.append((gt + 1, hi))


bubbleSortWithStats = bubble_sort_with_stats

selectionSortWithStats = selection_sort_with_stats

quickSort3Way = quick_sort_3_way
