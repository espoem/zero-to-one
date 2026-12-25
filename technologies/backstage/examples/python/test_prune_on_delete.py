"""Tests for the removal of entities."""

from hypothesis import given
from hypothesis import strategies as st

from lib.prune_on_delete import prune_on_delete

NAMES = st.sampled_from("abcd")
SOURCES = st.one_of(NAMES, st.sampled_from(["provider:x", "provider:y"]))


def test_an_entity_with_a_second_way_to_a_provider_stays() -> None:
    edges = [("provider:x", "a"), ("a", "c"), ("provider:y", "b"), ("b", "c")]
    assert prune_on_delete(edges, "provider:x", "a") == {"a"}


def test_two_entities_that_emit_each_other_do_not_keep_themselves_alive() -> None:
    assert prune_on_delete([("provider:x", "a"), ("a", "b"), ("b", "a")], "provider:x", "a") == {
        "a",
        "b",
    }


@given(st.sets(st.tuples(SOURCES, NAMES), max_size=12), NAMES)
def test_no_remaining_provider_names_a_removed_entity(
    edges: set[tuple[str, str]], removed: str
) -> None:
    gone = prune_on_delete(edges, "provider:x", removed)
    for source, target in edges - {("provider:x", removed)}:
        assert not (source.startswith("provider:") and target in gone)
