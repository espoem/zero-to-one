"""Tests for the index with tags."""

from hypothesis import given
from hypothesis import strategies as st

from lib.encrypted_index import TagIndex, tokens_of

KEY = b"a key for tests"


def test_equal_values_have_different_tags() -> None:
    index = TagIndex()
    tokens = tokens_of(KEY, "diabetes", 1)
    for id_ in "abc":
        index.add(id_, tokens[0])
    assert len(set(index.stolen)) == 3
    assert index.find(tokens) == ["a", "b", "c"]


def test_another_key_finds_nothing() -> None:
    index = TagIndex()
    index.add("a", tokens_of(KEY, "flu", 1)[0])
    assert index.find(tokens_of(b"a guess", "flu", 1)) == []


VALUES = st.sampled_from(["flu", "cold", "diabetes"])


@given(st.lists(st.tuples(VALUES, st.integers(0, 3)), max_size=12), VALUES)
def test_more_partitions_give_the_same_documents(
    entries: list[tuple[str, int]], wanted: str
) -> None:
    index = TagIndex()
    for n, (value, partition) in enumerate(entries):
        index.add(str(n), tokens_of(KEY, value, 4)[partition])
    expected = {str(n) for n, (value, _) in enumerate(entries) if value == wanted}
    assert set(index.find(tokens_of(KEY, wanted, 4))) == expected
