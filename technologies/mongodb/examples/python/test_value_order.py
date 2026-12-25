"""Tests for the order of values."""

import math
from datetime import UTC, datetime
from functools import cmp_to_key

from hypothesis import given
from hypothesis import strategies as st

from lib.bson_format import ObjectId, Value
from lib.value_order import compare_values, is_less_than

IN_ORDER: list[Value] = [
    None,
    math.nan,
    -5,
    2,
    2.5,
    2**60,
    "",
    "Z",
    "a",
    "ž",
    {},
    {"a": 1},
    {"a": 1, "b": 1},
    {"b": 0},
    {"a": "x"},
    [],
    [1],
    [1, 2],
    [2],
    ObjectId("65920080aabbccddee000001"),
    False,
    True,
    datetime(1970, 1, 1, tzinfo=UTC),
    datetime(1970, 1, 2, tzinfo=UTC),
]


def test_types_have_a_fixed_order_and_values_are_compared_inside_a_type() -> None:
    for i, a in enumerate(IN_ORDER):
        for j, b in enumerate(IN_ORDER):
            assert compare_values(a, b) == (i > j) - (i < j), (a, b)


def test_numbers_of_different_types_with_the_same_value_are_equal() -> None:
    assert compare_values(2, 2.0) == 0
    assert compare_values(2.0**53, 2**53 + 1) == -1


def test_a_comparison_in_a_query_matches_only_values_of_the_same_type() -> None:
    assert is_less_than(5, 10)
    assert not is_less_than("5", 10)
    assert not is_less_than(None, 10)


def test_a_comparison_with_an_array_asks_whether_one_element_matches() -> None:
    assert is_less_than([50, 5], 10)
    assert not is_less_than([50, 60], 10)


@given(st.permutations(range(len(IN_ORDER))))
def test_sorting_gives_the_same_result_for_every_start_order(order: list[int]) -> None:
    mixed = [IN_ORDER[i] for i in order]
    result = sorted(mixed, key=cmp_to_key(compare_values))
    assert all(a is b for a, b in zip(result, IN_ORDER, strict=True))
