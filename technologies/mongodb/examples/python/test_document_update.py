"""Tests for the update operators."""

from copy import deepcopy
from functools import reduce

import pytest
from hypothesis import given
from hypothesis import strategies as st

from lib.bson_format import Document
from lib.document_update import apply_update

ORDER: Document = {
    "_id": 1,
    "customer": {"name": "Ada"},
    "items": [{"sku": "a", "count": 1}],
    "tags": ["new"],
}


def test_a_path_reaches_into_documents_and_arrays() -> None:
    changed = apply_update(ORDER, {"$set": {"customer.city": "Brno"}, "$inc": {"items.0.count": 2}})
    expected = {"customer": {"name": "Ada", "city": "Brno"}, "items": [{"sku": "a", "count": 3}]}
    assert changed == ORDER | expected


def test_set_with_a_document_replaces_it() -> None:
    changed = apply_update(ORDER, {"$set": {"customer": {"city": "Brno"}}})
    assert changed["customer"] == {"city": "Brno"}


def test_missing_documents_and_lists_are_created() -> None:
    update: dict[str, Document] = {"$set": {"a.b.c": 1}, "$push": {"list": 2}, "$inc": {"n": 5}}
    assert apply_update({}, update) == {"a": {"b": {"c": 1}}, "n": 5, "list": [2]}


def test_push_adds_a_value_again_and_add_to_set_only_once() -> None:
    assert apply_update(ORDER, {"$push": {"tags": "new"}})["tags"] == ["new", "new"]
    assert apply_update(ORDER, {"$addToSet": {"tags": "new"}})["tags"] == ["new"]


def test_unset_of_a_missing_path_creates_nothing() -> None:
    assert apply_update({"a": 1}, {"$unset": {"b.c": ""}}) == {"a": 1}
    assert apply_update(ORDER, {"$unset": {"customer.name": ""}})["customer"] == {}


def test_two_operators_on_overlapping_paths_are_refused() -> None:
    with pytest.raises(ValueError, match="conflict"):
        apply_update(ORDER, {"$set": {"customer": {}}, "$inc": {"customer.visits": 1}})
    with pytest.raises(ValueError, match="conflict"):
        apply_update({"n": 1}, {"$set": {"n": 5}, "$inc": {"n": 1}})


def test_if_one_operator_fails_the_document_stays_as_it_was() -> None:
    before = deepcopy(ORDER)
    with pytest.raises(ValueError, match="inc"):
        apply_update(ORDER, {"$set": {"status": "paid"}, "$inc": {"customer.name": 1}})
    assert before == ORDER


@given(st.lists(st.integers(-1000, 1000)))
def test_the_order_of_increments_does_not_matter(amounts: list[int]) -> None:
    def total(steps: list[int]) -> Document:
        start: Document = {"n": 0}
        return reduce(lambda doc, n: apply_update(doc, {"$inc": {"n": n}}), steps, start)

    assert total(amounts) == total(amounts[::-1])
