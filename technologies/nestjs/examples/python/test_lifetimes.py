"""Tests for the lifetimes of objects."""

from hypothesis import given
from hypothesis import strategies as st

from lib.lifetimes import Definition, Lifetime, lifetimes

DECLARED = st.sampled_from([None, None, Lifetime.PER_GROUP, Lifetime.PER_REQUEST])
ROWS = st.lists(st.tuples(st.lists(st.integers(0, 7), max_size=3), DECLARED), max_size=8)


def search(definitions: dict[str, Definition], start: str) -> Lifetime:
    """Collect everything that a class can reach, stopping at declared lifetimes."""
    own = definitions[start].declared
    if own is not None:
        return own
    found, seen, waiting = Lifetime.SHARED, set[str](), [start]
    while waiting:
        name = waiting.pop()
        if name in seen:
            continue
        seen.add(name)
        declared = definitions[name].declared
        if declared is None:
            waiting.extend(definitions[name].needs)
        else:
            found = max(found, declared)
    return found


@given(ROWS)
def test_the_lifetimes_are_the_same_as_those_of_a_search(
    rows: list[tuple[list[int], Lifetime | None]],
) -> None:
    definitions = {
        f"P{i}": Definition([f"P{n}" for n in needs if n < len(rows)], declared)
        for i, (needs, declared) in enumerate(rows)
    }
    assert lifetimes(definitions) == {name: search(definitions, name) for name in definitions}


def test_one_class_per_request_changes_all_classes_above_it() -> None:
    result = lifetimes(
        {
            "Controller": Definition(["Service"]),
            "Service": Definition(["Logger", "Repository"]),
            "Repository": Definition(),
            "Logger": Definition(declared=Lifetime.PER_REQUEST),
        }
    )
    assert [name for name, life in result.items() if life == Lifetime.SHARED] == ["Repository"]


def test_a_declared_lifetime_is_not_shortened_by_what_the_class_needs() -> None:
    result = lifetimes(
        {
            "Prices": Definition(["User"], Lifetime.PER_GROUP),
            "User": Definition(declared=Lifetime.PER_REQUEST),
        }
    )
    assert result["Prices"] == Lifetime.PER_GROUP
