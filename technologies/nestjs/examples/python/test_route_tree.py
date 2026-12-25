"""Tests for the tree of routes."""

from hypothesis import given
from hypothesis import strategies as st

from lib.route_tree import RouteTree

WORD = st.sampled_from(["a", "b", "c"])
PATTERN = st.builds(
    lambda parts, is_open: [*parts, *(["*"] if is_open else [])],
    st.lists(WORD | st.just(":id"), max_size=3),
    st.booleans(),
)


def rank(segment: str) -> int:
    return {"*": 2, ":id": 1}.get(segment, 0)


def search(patterns: list[list[str]], path: list[str]) -> str | None:
    """Try every pattern and keep the most specific one that fits."""

    def fits(own: list[str]) -> bool:
        is_open = own[-1:] == ["*"]
        if len(path) < len(own) if is_open else len(path) != len(own):
            return False
        return all(rank(s) > 0 or s == w for s, w in zip(own, path, strict=False))

    fitting = sorted((p for p in patterns if fits(p)), key=lambda p: [*map(rank, p), 2])
    return "/".join(fitting[0]) if fitting else None


@given(st.lists(PATTERN, max_size=8, unique_by=tuple), st.lists(WORD, max_size=4))
def test_the_tree_finds_the_same_route_as_a_search(
    patterns: list[list[str]], path: list[str]
) -> None:
    tree = RouteTree()
    for pattern in patterns:
        tree.add("/".join(pattern), "/".join(pattern))
    found = tree.find("/".join(path))
    assert (found[0] if found else None) == search(patterns, path)


def test_the_order_of_the_routes_does_not_matter() -> None:
    tree = RouteTree()
    tree.add("/rooms/:id", "one")
    tree.add("/rooms/free", "free")
    assert tree.find("/rooms/free") == ("free", {})
    assert tree.find("/rooms/blue") == ("one", {"id": "blue"})


def test_a_fixed_word_that_leads_nowhere_gives_way_to_a_parameter() -> None:
    tree = RouteTree()
    tree.add("/rooms/free/today", "today")
    tree.add("/rooms/:id/bookings", "bookings")
    assert tree.find("/rooms/free/bookings") == ("bookings", {"id": "free"})


def test_routes_that_share_a_step_keep_their_own_parameter_names() -> None:
    tree = RouteTree()
    tree.add("/rooms/:id", "one")
    tree.add("/rooms/:room/times", "times")
    tree.add("/rooms/:folder/*", "files")
    assert tree.find("/rooms/blue") == ("one", {"id": "blue"})
    assert tree.find("/rooms/blue/times") == ("times", {"room": "blue"})
    assert tree.find("/rooms/blue/a/b") == ("files", {"folder": "blue", "*": "a/b"})
