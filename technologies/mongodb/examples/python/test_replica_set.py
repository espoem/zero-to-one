"""Tests for elections and confirmed writes."""

from hypothesis import given
from hypothesis import strategies as st

from lib.replica_set import Member, ReplicaSet


def started() -> ReplicaSet:
    """Three members; member 0 is the primary of term 1."""
    replica_set = ReplicaSet(3)
    assert replica_set.elect(0, [1, 2])
    return replica_set


def test_a_write_that_only_the_old_primary_has_is_undone_when_it_returns() -> None:
    replica_set = started()
    replica_set.write(0)
    assert replica_set.confirmed(0) == 0
    replica_set.elect(1, [2])
    replica_set.write(1)
    assert replica_set.sync(0, 1) == 1
    assert replica_set.members[0] == Member(2, False, [2])


def test_a_member_that_misses_a_confirmed_write_cannot_become_primary() -> None:
    replica_set = started()
    replica_set.write(0)
    replica_set.sync(1, 0)
    assert replica_set.confirmed(0) == 1
    assert not replica_set.elect(2, [0, 1])


def test_an_old_primary_accepts_writes_but_cannot_confirm_them() -> None:
    replica_set = started()
    replica_set.elect(1, [2])
    assert replica_set.write(0)
    assert replica_set.confirmed(0) == 0


def test_a_new_primary_confirms_old_writes_only_together_with_a_new_one() -> None:
    replica_set = started()
    replica_set.write(0)
    replica_set.elect(0, [1])
    replica_set.sync(1, 0)
    assert replica_set.confirmed(0) == 0
    replica_set.write(0)
    replica_set.sync(1, 0)
    assert replica_set.confirmed(0) == 2


MEMBERS = st.integers(0, 4)
STEPS = st.tuples(
    st.sampled_from(["elect", "write", "sync", "sync"]), MEMBERS, st.sets(MEMBERS, min_size=1)
)


@given(st.lists(STEPS, max_size=60))
def test_confirmed_writes_stay_on_more_than_half_of_the_members(
    steps: list[tuple[str, int, set[int]]],
) -> None:
    replica_set = ReplicaSet(5)
    safe: list[int] = []
    for action, index, others in steps:
        if action == "elect":
            replica_set.elect(index, others - {index})
        elif action == "write":
            replica_set.write(index)
        else:
            replica_set.sync(index, min(others))
        for number, member in enumerate(replica_set.members):
            safe = max(safe, member.log[: replica_set.confirmed(number)], key=len)
        holders = [member for member in replica_set.members if member.log[: len(safe)] == safe]
        assert len(holders) >= 3
