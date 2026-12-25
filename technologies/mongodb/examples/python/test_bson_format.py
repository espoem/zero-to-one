"""Tests for the binary format, compared with the driver."""

from datetime import UTC, datetime

import bson
import pytest
from hypothesis import given
from hypothesis import strategies as st

from lib.bson_format import Document, ObjectId, Value, decode_document, encode_document

names = st.text(st.characters(exclude_characters="\0", codec="utf-8"), max_size=5)
values: st.SearchStrategy[Value] = st.recursive(
    st.none()
    | st.booleans()
    | st.integers(-(2**63), 2**63 - 1)
    | st.floats(allow_nan=False)
    | st.text(st.characters(codec="utf-8"))
    | st.integers(-(10**12), 10**12).map(
        lambda ms: datetime.fromtimestamp(ms // 1000, UTC).replace(microsecond=ms % 1000 * 1000)
    )
    | st.binary(min_size=12, max_size=12).map(lambda data: ObjectId(data.hex())),
    lambda inner: st.lists(inner, max_size=4) | st.dictionaries(names, inner, max_size=4),
    max_leaves=10,
)
documents: st.SearchStrategy[Document] = st.dictionaries(names, values, max_size=5)


def for_driver(value: Value) -> object:
    """Replaces our ObjectId with the class of the driver."""
    match value:
        case ObjectId():
            return bson.ObjectId(value.hex)
        case list():
            return [for_driver(item) for item in value]
        case dict():
            return {name: for_driver(item) for name, item in value.items()}
        case _:
            return value


def test_a_small_document_has_the_bytes_that_the_specification_describes() -> None:
    parts = [
        "1c000000",
        "02",
        "6e616d6500",
        "04000000",
        "41646100",
        "10",
        "61676500",
        "24000000",
        "00",
    ]
    assert encode_document({"name": "Ada", "age": 36}).hex() == "".join(parts)


@given(documents)
def test_our_bytes_equal_the_bytes_of_the_driver(document: Document) -> None:
    expected = {name: for_driver(value) for name, value in document.items()}
    assert encode_document(document) == bson.encode(expected)


@given(documents)
def test_decoding_returns_the_document_that_was_encoded(document: Document) -> None:
    assert decode_document(encode_document(document)) == document


def test_the_order_of_the_fields_is_part_of_the_document() -> None:
    assert encode_document({"a": 1, "b": 2}) != encode_document({"b": 2, "a": 1})


def test_a_whole_number_above_32_bits_keeps_all_digits_in_python() -> None:
    assert encode_document({"v": 2**31 - 1})[4] == 0x10
    assert encode_document({"v": 2**31})[4] == 0x12
    assert decode_document(encode_document({"v": 9007199254740993}))["v"] == 9007199254740993


def test_an_object_id_contains_its_creation_time_in_whole_seconds() -> None:
    assert ObjectId("65920080aabbccddee000001").created_at == datetime(2024, 1, 1, tzinfo=UTC)
    with pytest.raises(ValueError, match="24 hexadecimal"):
        ObjectId("42")


def test_a_cut_document_is_rejected() -> None:
    with pytest.raises(ValueError, match="length"):
        decode_document(encode_document({"name": "Ada"})[:-1])
