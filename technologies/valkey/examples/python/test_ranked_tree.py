from dataclasses import dataclass

from hypothesis import given
from hypothesis import strategies as st

from lib.ranked_tree import RankedTree


@dataclass(frozen=True, slots=True)
class Entry:
    """A member name paired with a numeric score."""

    score: int
    member: str


def by_score_then_member(a: Entry, b: Entry) -> int:
    """Orders entries by score ascending, then by the UTF-8 bytes of the member."""
    if a.score != b.score:
        return a.score - b.score
    left, right = a.member.encode(), b.member.encode()
    return (left > right) - (left < right)


def test_equal_scores_are_ordered_by_the_bytes_of_the_member() -> None:
    tree = RankedTree(by_score_then_member)
    for member in ["b", "a", "Z", "player:9", "player:10"]:
        tree.insert(Entry(5, member))
    members = [
        entry.member if (entry := tree.at(rank)) is not None else None for rank in range(tree.size)
    ]
    assert members == ["Z", "a", "b", "player:10", "player:9"]


@given(
    st.integers(3, 6),
    st.lists(st.tuples(st.booleans(), st.integers(0, 60)), max_size=300),
)
def test_the_tree_gives_the_same_positions_as_a_sorted_array(
    capacity: int, commands: list[tuple[bool, int]]
) -> None:
    tree: RankedTree[int] = RankedTree(lambda a, b: a - b, capacity)
    expected: set[int] = set()
    for insert, item in commands:
        if insert:
            assert tree.insert(item) == (item not in expected)
            expected.add(item)
        else:
            was_present = item in expected
            expected.discard(item)
            assert tree.delete(item) == was_present
    ordered = sorted(expected)
    assert tree.size == len(ordered)
    for rank, item in enumerate(ordered):
        assert tree.at(rank) == item
        assert tree.rank_of(item) == rank
    assert tree.at(len(ordered)) is None
    assert tree.rank_of(61) is None
