from hypothesis import given
from hypothesis import strategies as st

from lib.assignors import Assignment, range_assign, sticky_assign

_member_names = st.lists(
    st.sampled_from(["a", "b", "c", "d", "e", "f"]),
    min_size=1,
    max_size=6,
    unique=True,
)


def _assert_balanced(assignment: Assignment, partitions: int) -> None:
    owned = sorted(partition for group in assignment.values() for partition in group)
    assert owned == list(range(partitions))
    sizes = [len(group) for group in assignment.values()]
    assert max(sizes) - min(sizes) <= 1


def _owners(assignment: Assignment) -> dict[int, str]:
    return {
        partition: member for member, partitions in assignment.items() for partition in partitions
    }


@given(_member_names, _member_names, st.integers(min_value=0, max_value=20))
def test_every_partition_has_exactly_one_owner_and_shares_differ_by_at_most_one(
    before: list[str], after: list[str], partitions: int
) -> None:
    previous = range_assign(before, partitions)
    _assert_balanced(previous, partitions)
    _assert_balanced(range_assign(after, partitions), partitions)
    _assert_balanced(sticky_assign(previous, after, partitions), partitions)


@given(_member_names, _member_names, st.integers(min_value=0, max_value=20))
def test_sticky_assignment_moves_the_smallest_possible_number_of_partitions(
    before: list[str], after: list[str], partitions: int
) -> None:
    previous = range_assign(before, partitions)
    next_assignment = sticky_assign(previous, after, partitions)
    old = _owners(previous)
    kept = sum(
        1 for partition, member in _owners(next_assignment).items() if old.get(partition) == member
    )
    # Oracle: a balanced assignment has `remainder` shares of size + 1. Give them to the members
    # that can use them, and each member keeps at most min(owned, share).
    share, remainder = divmod(partitions, len(after))
    owned = [len(previous.get(member, ())) for member in after]
    base = sum(min(count, share) for count in owned)
    extra = min(remainder, sum(1 for count in owned if count > share))
    assert kept == base + extra


def test_one_new_member_moves_two_of_six_partitions_when_sticky_and_three_with_range() -> None:
    before = range_assign(["a", "b"], 6)
    old = _owners(before)

    def moved(next_assignment: Assignment) -> int:
        return sum(
            1
            for partition, member in _owners(next_assignment).items()
            if old.get(partition) != member
        )

    assert moved(sticky_assign(before, ["a", "b", "c"], 6)) == 2
    assert moved(range_assign(["a", "b", "c"], 6)) == 3


def test_range_gives_the_first_member_the_extra_partition_of_every_topic() -> None:
    per_topic = [range_assign(["a", "b"], 3) for _ in range(10)]
    total = [sum(len(assignment[member]) for assignment in per_topic) for member in ("a", "b")]
    assert total == [20, 10]
