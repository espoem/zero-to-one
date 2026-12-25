"""Tests for an index with several fields."""

import pytest
from hypothesis import given
from hypothesis import strategies as st

from lib.bson_format import Document
from lib.compound_index import CompoundIndex, IndexField, Range, keys_of


def orders(*paths: str) -> CompoundIndex:
    """1,000 orders of 10 customers on 100 days."""
    index = CompoundIndex(*map(IndexField, paths))
    for order in range(1000):
        index.put(order, {"customer": order % 10, "day": order // 10})
    return index


def test_a_range_on_the_first_field_makes_the_scan_touch_keys_of_other_customers() -> None:
    days, customer = Range((10,), (60,)), Range.exactly(3)
    ids, few = orders("customer", "day").scan(customer, days)
    same, many = orders("day", "customer").scan(days, customer)
    assert ids == same
    assert len(ids) == 51
    assert few <= 52
    assert many > 100


def test_an_array_gives_one_key_for_each_different_item() -> None:
    assert keys_of({"sizes": [42, 41, 42]}, [IndexField("sizes")]) == [(42,), (41,)]


def test_fields_under_the_same_array_stay_together_in_a_key() -> None:
    fields = [IndexField("attributes.k"), IndexField("attributes.v")]
    lamp: Document = {"attributes": [{"k": "power", "v": 9}, {"k": "socket", "v": "E27"}]}
    assert keys_of(lamp, fields) == [("power", 9), ("socket", "E27")]


def test_two_arrays_next_to_each_other_cannot_share_an_index() -> None:
    with pytest.raises(ValueError, match="parallel arrays"):
        keys_of({"a": [1, 2], "b": [3, 4]}, [IndexField("a"), IndexField("b")])


def test_a_missing_field_has_the_key_null_so_a_unique_index_allows_it_once() -> None:
    index = CompoundIndex(IndexField("email"), unique=True)
    index.put(1, {"name": "Ada"})
    with pytest.raises(ValueError, match="duplicate key"):
        index.put(2, {"name": "Bob"})
    assert len(index) == 1


SMALL = st.integers(0, 4)
LIMITS = st.tuples(SMALL, SMALL)


@given(st.lists(LIMITS), LIMITS, LIMITS, st.sampled_from([1, -1]))
def test_a_scan_finds_the_same_documents_as_looking_at_each_one(
    pairs: list[tuple[int, int]], first: tuple[int, int], second: tuple[int, int], direction: int
) -> None:
    index = CompoundIndex(IndexField("a"), IndexField("b", direction))
    for identity, (a, b) in enumerate(pairs):
        index.put(identity, {"a": a, "b": b})
    expected = [
        i
        for i, (a, b) in enumerate(pairs)
        if first[0] <= a <= first[1] and second[0] <= b <= second[1]
    ]
    ranges = [Range((low,), (high,)) for low, high in (first, second)]
    assert sorted(index.scan(*ranges)[0]) == expected
