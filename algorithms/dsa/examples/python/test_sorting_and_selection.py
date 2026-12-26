"""Tests for sorting and selection markers."""

import random
from collections.abc import Sequence

from hypothesis import given, settings
from hypothesis import strategies as st

from lib.sorting_and_selection import (
    SortResult,
    SortStats,
    bubble_sort_with_stats,
    bubbleSortWithStats,
    quick_sort_3_way,
    quickSort3Way,
    rotation_start,
    search_rotated,
    selection_sort_with_stats,
    selectionSortWithStats,
)


def _asc(a: int, b: int) -> int:
    return (a > b) - (a < b)


def _by_key(a: tuple[int, str], b: tuple[int, str]) -> int:
    return (a[0] > b[0]) - (a[0] < b[0])


def _inversion_count(keys: Sequence[int]) -> int:
    return sum(1 for i in range(len(keys)) for j in range(i + 1, len(keys)) if keys[i] > keys[j])


def test_bubble_and_selection_exact_counts_sorted_and_reversed() -> None:
    assert bubbleSortWithStats is bubble_sort_with_stats
    assert selectionSortWithStats is selection_sort_with_stats
    for size in [2, 5, 17]:
        ascending = list(range(1, size + 1))
        descending = list(reversed(ascending))
        bubble_asc = bubble_sort_with_stats(ascending, _asc)
        assert bubble_asc == SortResult(ascending, SortStats(size - 1, 0))
        bubble_desc = bubble_sort_with_stats(descending, _asc)
        assert bubble_desc.sorted == ascending
        assert bubble_desc.stats == SortStats(size * (size - 1) // 2, size * (size - 1) // 2)

        selection_asc = selection_sort_with_stats(ascending, _asc)
        assert selection_asc.sorted == ascending
        assert selection_asc.stats == SortStats(size * (size - 1) // 2, 0)
        selection_desc = selection_sort_with_stats(descending, _asc)
        assert selection_desc.sorted == ascending
        assert selection_desc.stats == SortStats(size * (size - 1) // 2, size // 2)


def test_bubble_and_selection_deterministic_edge_cases() -> None:
    for values in ([], [7]):
        for algorithm in (bubble_sort_with_stats, selection_sort_with_stats):
            result = algorithm(values, _asc)
            assert result.sorted == values
            assert result.stats == SortStats(0, 0)

    assert bubble_sort_with_stats([2, 2, 2, 2], _asc).stats == SortStats(3, 0)
    assert selection_sort_with_stats([2, 2, 2, 2], _asc).stats == SortStats(6, 0)
    assert bubble_sort_with_stats([2, 1, 2], _asc).stats == SortStats(3, 1)
    assert selection_sort_with_stats([2, 1, 2], _asc).stats == SortStats(3, 1)

    original = [3, 1, 2]
    snapshot = list(original)
    result = bubble_sort_with_stats(original, _asc)
    assert original == snapshot
    assert result.comparisons == result.stats.comparisons
    assert result.swaps == result.stats.swaps


def test_selection_sort_instability_counterexample_and_bubble_stability() -> None:
    tagged = [(2, "a"), (2, "b"), (1, "c")]
    selected = selection_sort_with_stats(tagged, _by_key)
    assert [f"{key}:{tag}" for key, tag in selected.sorted] == ["1:c", "2:b", "2:a"]

    bubbled = bubble_sort_with_stats(tagged, _by_key)
    assert [f"{key}:{tag}" for key, tag in bubbled.sorted] == ["1:c", "2:a", "2:b"]


@settings(deadline=None, max_examples=100, database=None)
@given(st.lists(st.integers(min_value=-20, max_value=20), max_size=35))
def test_bubble_and_selection_property_sorting_and_stats(keys: list[int]) -> None:
    raw = [(key, str(index).zfill(3)) for index, key in enumerate(keys)]
    expected_keys = sorted(keys)
    bubble = bubble_sort_with_stats(raw, _by_key)
    assert [key for key, _ in bubble.sorted] == expected_keys
    assert bubble.stats.swaps == _inversion_count(keys)
    assert bubble.stats.swaps <= len(keys) * (len(keys) - 1) // 2
    for i in range(1, len(bubble.sorted)):
        if bubble.sorted[i - 1][0] == bubble.sorted[i][0]:
            assert bubble.sorted[i - 1][1] < bubble.sorted[i][1]

    selection = selection_sort_with_stats(raw, _by_key)
    assert [key for key, _ in selection.sorted] == expected_keys
    expected_comparisons = 0 if len(keys) < 2 else len(keys) * (len(keys) - 1) // 2
    assert selection.stats.comparisons == expected_comparisons
    assert selection.stats.swaps <= max(0, len(keys) - 1)


def test_quick_sort_3_way_deterministic_edges_and_partial_range() -> None:
    assert quickSort3Way is quick_sort_3_way
    rng = random.Random(7)
    data = [4, 2, 4, 3, 4, 1, 4, 2, 4, 4]
    quick_sort_3_way(data, rng=rng)
    assert data == [1, 2, 2, 3, 4, 4, 4, 4, 4, 4]

    for values in ([], [1], [5, 5, 5, 5], [1, 2, 3, 4], [4, 3, 2, 1], [3, 1, 2, 1, 3]):
        copy = list(values)
        quick_sort_3_way(copy, rng=random.Random(3))
        assert copy == sorted(values)

    partial = [9, 5, 3, 1, 7]
    quick_sort_3_way(partial, 1, 3, rng=random.Random(1))
    assert partial == [9, 1, 3, 5, 7]

    large_equal = [4] * 2000
    quick_sort_3_way(large_equal, rng=random.Random(2))
    assert large_equal == [4] * 2000


@settings(deadline=None, max_examples=120, database=None)
@given(st.lists(st.integers(min_value=-1000, max_value=1000), max_size=80))
def test_quick_sort_3_way_property_matches_sorted(values: list[int]) -> None:
    copy = list(values)
    quick_sort_3_way(copy)
    assert copy == sorted(values)


@given(
    values=st.lists(st.integers(0, 6), max_size=12),
    shift=st.integers(0, 20),
    target=st.integers(-1, 7),
)
@settings(max_examples=300)
def test_rotated_search_agrees_with_a_linear_scan(
    values: list[int], shift: int, target: int
) -> None:
    ordered = sorted(values)
    cut = shift % len(ordered) if ordered else 0
    rotated = ordered[cut:] + ordered[:cut]

    start = rotation_start(rotated)
    assert rotated[start:] + rotated[:start] == ordered

    found = search_rotated(rotated, target)
    assert (found != -1) == (target in rotated)
    if found != -1:
        assert rotated[found] == target


def test_removing_an_equal_last_element_keeps_the_start() -> None:
    assert rotation_start([1, 1, 1, 0, 1]) == 3
    assert rotation_start([1, 1, 2, 1]) == 3
