"""Module 01 markers: binary-search lower bound and checked insertion sort."""

from collections.abc import Sequence
from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class InsertionSortResult:
    """Sorted copy plus exact comparison and shift (swap-stat) counts."""

    sorted: list[float]
    comparisons: int
    swaps: int


def insertion_sort_checked(values: Sequence[float]) -> InsertionSortResult:
    """Insertion sort that checks its sorted-prefix and permutation invariant.

    The invariant is asserted at the top of every outer iteration, mirroring
    the CLRS proof and the TypeScript baseline. ``swaps`` counts the element
    shifts performed by the inner loop (equal to the input inversion count).
    """
    work = list(values)
    original = list(values)
    comparisons = 0
    swaps = 0

    for j in range(1, len(work)):
        prefix = work[:j]
        assert prefix == sorted(prefix), "prefix sorted at loop top"
        assert sorted(prefix) == sorted(original[:j]), "prefix is a permutation"

        key = work[j]
        i = j - 1
        while i >= 0:
            comparisons += 1
            if work[i] > key:
                work[i + 1] = work[i]
                swaps += 1
                i -= 1
            else:
                break
        work[i + 1] = key

    return InsertionSortResult(sorted=work, comparisons=comparisons, swaps=swaps)


insertionSortChecked = insertion_sort_checked
