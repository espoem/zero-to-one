"""Tests for changes to a document."""

from hypothesis import given
from hypothesis import strategies as st

from lib.merge_patch import Json, create_patch, merge_patch

names = st.sampled_from(["a", "b", "c"])
# No `None` inside: a merge patch cannot store it.
values: st.SearchStrategy[Json] = st.recursive(
    st.integers(0, 2) | st.lists(st.integers(0, 2), max_size=2),
    lambda inner: st.dictionaries(names, inner, max_size=3),
    max_leaves=8,
)
documents = st.dictionaries(names, values, max_size=3)


@given(documents, documents)
def test_a_patch_between_two_documents_makes_the_second_out_of_the_first(
    before: dict[str, Json], after: dict[str, Json]
) -> None:
    patch = create_patch(before, after)
    assert merge_patch(before, patch) == after
    assert merge_patch(after, patch) == after  # a repeated request changes nothing


def test_a_missing_field_stays_and_none_removes_it_and_a_list_is_replaced() -> None:
    document: Json = {"title": "Contract", "note": "draft", "tags": ["a", "b"]}
    changed = merge_patch(document, {"note": None, "tags": ["c"]})
    assert changed == {"title": "Contract", "tags": ["c"]}
