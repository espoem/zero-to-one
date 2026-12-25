from typing import Literal, cast

from hypothesis import given
from hypothesis import strategies as st

from lib.share_partition import Delivered, SharePartition


def _with_records(count: int, partition: SharePartition | None = None) -> SharePartition:
    partition = SharePartition(3, 10) if partition is None else partition
    for _ in range(count):
        partition.append()
    return partition


def _offsets(delivered: list[Delivered]) -> list[int]:
    return [record.offset for record in delivered]


def _steps_strategy() -> st.SearchStrategy[list[tuple[str, str, int]]]:
    return st.lists(
        st.tuples(
            st.sampled_from(["a", "b", "c"]),
            st.one_of(
                [st.just("acquire") for _ in range(2)]
                + [st.just(action) for action in ("accept", "release", "reject", "renew", "wait")]
            ),
            st.integers(min_value=0, max_value=5),
        ),
        max_size=80,
    )


def test_two_members_read_different_records_of_the_same_partition() -> None:
    partition = _with_records(4)
    assert _offsets(partition.acquire("a", 2, 0)) == [0, 1]
    assert _offsets(partition.acquire("b", 2, 0)) == [2, 3]


def test_a_released_record_is_delivered_again_after_later_records() -> None:
    partition = _with_records(3)
    partition.acquire("a", 1, 0)
    assert _offsets(partition.acquire("b", 1, 0)) == [1]
    partition.acknowledge("a", 0, "release", 1)
    assert partition.acquire("b", 1, 1) == [Delivered(offset=0, delivery_count=2)]


def test_an_acknowledgement_after_the_lock_expired_is_refused() -> None:
    partition = _with_records(1)
    partition.acquire("slow", 1, 0)
    assert partition.acquire("b", 1, 10) == [Delivered(offset=0, delivery_count=2)]
    assert not partition.acknowledge("slow", 0, "accept", 11)
    assert partition.acknowledge("b", 0, "accept", 11)


def test_renewing_keeps_the_lock_without_a_new_delivery() -> None:
    partition = _with_records(1)
    partition.acquire("a", 1, 0)
    assert partition.acknowledge("a", 0, "renew", 9)
    assert partition.acquire("b", 1, 15) == []
    assert partition.records[0].count == 1


def test_a_record_that_no_member_finishes_is_archived_at_the_delivery_limit() -> None:
    partition = _with_records(1)
    for now in (0, 10, 20):
        assert len(partition.acquire("a", 1, now)) == 1
    assert partition.acquire("a", 1, 30) == []
    assert partition.records[0].state == "archived"
    assert partition.start_offset == 1


def test_unfinished_records_use_up_the_lock_limit_and_stop_the_partition() -> None:
    partition = _with_records(5, SharePartition(3, 10, 2))
    assert _offsets(partition.acquire("a", 5, 0)) == [0, 1]
    assert partition.acquire("b", 5, 0) == []
    partition.acknowledge("a", 1, "accept", 1)
    assert _offsets(partition.acquire("b", 5, 1)) == [2]
    assert partition.start_offset == 0


@given(_steps_strategy())
def test_every_record_ends_once_whatever_the_members_do(
    steps: list[tuple[str, str, int]],
) -> None:
    partition = _with_records(6)
    finished: set[int] = set()
    now = 0
    for member, action, offset in steps:
        if action == "wait":
            now += 4
        elif action == "acquire":
            for record in partition.acquire(member, 2, now):
                assert record.offset not in finished
                assert record.delivery_count <= 3
        elif action in ("accept", "release", "reject", "renew") and partition.acknowledge(
            member,
            offset,
            cast(Literal["accept", "release", "reject", "renew"], action),
            now,
        ):
            assert offset not in finished
            if action in ("accept", "reject"):
                finished.add(offset)
    for _ in range(3):
        now += 10
        partition.acquire("last", 6, now)
    partition.acquire("last", 6, now + 10)
    assert partition.start_offset == 6
