"""Tests for the search of a provider in the modules."""

from collections.abc import Iterator

from hypothesis import given
from hypothesis import strategies as st

from lib.module_lookup import ModuleShape, find_owner

NUMBERS = st.lists(st.integers(0, 6), max_size=4, unique=True)
ROWS = st.lists(st.tuples(st.booleans(), st.booleans(), NUMBERS, NUMBERS), min_size=1, max_size=7)


def visible(modules: dict[str, ModuleShape], user: str, first: bool = True) -> Iterator[str]:
    """All owners that a module can see, in the order of the paths."""
    for name in modules[user].imports:
        if first or name in modules[user].exports:
            if "T" in modules[name].exports:
                yield name
            yield from visible(modules, name, first=False)


@given(ROWS)
def test_the_owner_is_the_first_one_of_a_walk_over_all_paths(
    rows: list[tuple[bool, bool, list[int], list[int]]],
) -> None:
    modules = {}
    for i, (provides, exports, imports, passes_on) in enumerate(rows):
        known = [n for n in imports if n < i]
        modules[f"M{i}"] = ModuleShape(
            provides=["T"] if provides else [],
            exports=(["T"] if provides and exports else [])
            + [f"M{n}" for n in known if n in passes_on],
            imports=[f"M{n}" for n in known],
        )
    for name, shape in modules.items():
        expected = name if shape.provides else next(visible(modules, name), None)
        assert find_owner(modules, name, "T") == expected


def test_modules_that_import_each_other_do_not_lead_to_an_endless_search() -> None:
    modules = {
        "Rooms": ModuleShape(exports=["Bookings"], imports=["Bookings"]),
        "Bookings": ModuleShape(exports=["Rooms"], imports=["Rooms"]),
    }
    assert find_owner(modules, "Rooms", "T") is None
