"""Tests for recurrences and amortization markers."""

from collections.abc import Sequence

from hypothesis import given, settings
from hypothesis import strategies as st

from lib.recurrences_and_amortization import (
    InsertionSortResult,
    insertion_sort_checked,
    insertionSortChecked,
)


def inversion_count(values: Sequence[float]) -> int:
    return sum(
        1 for i in range(len(values)) for j in range(i + 1, len(values)) if values[i] > values[j]
    )


def test_insertion_sort_checked_edges_and_exact_counts() -> None:
    result = insertion_sort_checked([5, 2, 4, 6, 1, 3])
    assert isinstance(result, InsertionSortResult)
    assert result.sorted == [1, 2, 3, 4, 5, 6]
    assert result.comparisons == 12
    assert result.swaps == inversion_count([5, 2, 4, 6, 1, 3])
    assert insertionSortChecked is insertion_sort_checked

    for size in [2, 5, 17, 64]:
        ascending = list(range(size))
        descending = list(reversed(ascending))
        asc_result = insertion_sort_checked(ascending)
        assert asc_result.sorted == ascending
        assert asc_result.comparisons == size - 1
        assert asc_result.swaps == 0
        desc_result = insertion_sort_checked(descending)
        assert desc_result.sorted == ascending
        assert desc_result.comparisons == size * (size - 1) // 2
        assert desc_result.swaps == size * (size - 1) // 2

    assert insertion_sort_checked([]) == InsertionSortResult([], 0, 0)
    assert insertion_sort_checked([7]) == InsertionSortResult([7], 0, 0)
    assert insertion_sort_checked([2, 2, 2]).comparisons == 2
    assert insertion_sort_checked([2, 2, 2]).swaps == 0


def test_insertion_sort_checked_does_not_mutate_input_and_handles_duplicates() -> None:
    original = [3, 1, 3, 2, 1, 2]
    snapshot = list(original)
    result = insertion_sort_checked(original)
    assert original == snapshot
    assert result.sorted == [1, 1, 2, 2, 3, 3]
    assert result.swaps == inversion_count(original)


@settings(deadline=None, max_examples=120, database=None)
@given(st.lists(st.integers(min_value=-50, max_value=50), max_size=40))
def test_insertion_sort_checked_property_sorted_permutation_and_stats(xs: list[int]) -> None:
    snapshot = list(xs)
    result = insertion_sort_checked(xs)
    assert xs == snapshot
    assert result.sorted == sorted(xs)
    assert sorted(result.sorted) == sorted(xs)
    assert result.swaps == inversion_count(xs)
    assert result.swaps <= result.comparisons
    if len(xs) >= 2:
        assert result.comparisons >= len(xs) - 1
        assert result.comparisons <= len(xs) * (len(xs) - 1) // 2


def test_insertion_sort_checked_negative_empty_and_single_have_zero_stats() -> None:
    for values in ([], [42]):
        result = insertion_sort_checked(values)
        assert result.comparisons == 0
        assert result.swaps == 0
