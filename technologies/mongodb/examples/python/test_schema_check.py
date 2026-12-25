"""Tests for the document rules."""

from hypothesis import given
from hypothesis import strategies as st

from lib.bson_format import Document
from lib.schema_check import Schema, check

PRODUCT = Schema(
    bson_type=("object",),
    required=["name", "price"],
    properties={
        "name": Schema(bson_type=("string",)),
        "price": Schema(bson_type=("number",), minimum=0),
        "state": Schema(enum=["draft", "active"]),
        "sizes": Schema(bson_type=("array",), max_items=3, items=Schema(bson_type=("int",))),
    },
)


def test_a_valid_document_breaks_no_rule() -> None:
    assert (
        check({"name": "Shoe", "price": 59.9, "state": "active", "sizes": [41, 42]}, PRODUCT) == []
    )


def test_each_broken_rule_gives_one_message_with_its_path() -> None:
    assert check({"price": "5", "state": "old", "sizes": [1, "L", 3, 4]}, PRODUCT) == [
        "name: missing",
        "price: string is not number",
        "state: not in the list",
        "sizes: more than 3 items",
        "sizes.1: string is not int",
    ]


def test_a_typing_error_in_a_field_name_passes_unless_unknown_fields_are_forbidden() -> None:
    document: Document = {"name": "Shoe", "price": 1, "prise": 2}
    assert check(document, PRODUCT) == []
    assert check(document, PRODUCT.closed()) == ["prise: unknown field"]


def test_a_required_field_may_be_null_if_the_type_is_not_checked() -> None:
    assert check({"name": None}, Schema(required=["name"])) == []
    assert check({"name": None}, PRODUCT) == ["price: missing", "name: null is not string"]


@given(st.dictionaries(st.sampled_from(["name", "price", "state"]), st.text() | st.integers()))
def test_adding_a_field_that_has_no_rule_never_changes_the_result(
    values: dict[str, str | int],
) -> None:
    document: Document = {**values}
    assert check({**document, "note": True}, PRODUCT) == check(document, PRODUCT)
