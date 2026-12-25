from hypothesis import given
from hypothesis import strategies as st

from lib.replicated_partition import ReplicatedPartition


def _catch_up(partition: ReplicatedPartition, *followers: int) -> None:
    for follower in followers:
        for _ in range(10):
            partition.replicate(follower)


def _values(partition: ReplicatedPartition, id: int) -> list[str]:
    return [entry.value for entry in partition.replicas[id].log]


def _steps_strategy() -> st.SearchStrategy[list[tuple[str, int]]]:
    return st.lists(
        st.one_of(
            [st.just(("produce", 0)) for _ in range(3)]
            + [
                st.tuples(st.just("replicate"), st.integers(min_value=0, max_value=2))
                for _ in range(6)
            ]
            + [
                st.tuples(st.just("drop_lagging"), st.integers(min_value=0, max_value=2)),
                st.tuples(st.just("crash"), st.integers(min_value=0, max_value=2)),
            ]
            + [
                st.tuples(st.just("restart"), st.integers(min_value=0, max_value=2))
                for _ in range(2)
            ]
        ),
        max_size=80,
    )


def test_a_record_is_committed_when_all_in_sync_replicas_have_it() -> None:
    partition = ReplicatedPartition(3, 2)
    partition.produce("a")
    _catch_up(partition, 1)
    assert partition.high_watermark == 0
    _catch_up(partition, 2)
    assert partition.high_watermark == 1


def test_removing_a_slow_follower_lets_the_high_watermark_advance() -> None:
    partition = ReplicatedPartition(3, 2)
    partition.produce("a")
    _catch_up(partition, 1)
    partition.drop_lagging(2)
    assert partition.high_watermark == 1


def test_below_min_insync_replicas_the_partition_refuses_writes_and_commits_nothing() -> None:
    partition = ReplicatedPartition(3, 2)
    partition.crash(1)
    partition.produce("a")
    partition.crash(2)
    assert partition.produce("b") == "not-enough-replicas"
    assert partition.high_watermark == 0


def test_an_unconfirmed_record_on_a_crashed_leader_is_cut_when_it_returns() -> None:
    partition = ReplicatedPartition(3, 2)
    partition.produce("only on the leader")
    partition.crash(0)
    partition.produce("b")
    partition.restart(0)
    _catch_up(partition, 0, 1, 2)
    assert _values(partition, 0) == ["b"]


def test_a_new_leader_does_not_count_records_a_follower_copied_from_the_old_one() -> None:
    partition = ReplicatedPartition(3, 2)
    partition.produce("a")
    partition.replicate(2)
    partition.crash(0)
    partition.produce("b")
    assert partition.high_watermark == 0, "replica 2 holds a different record at offset 0"
    _catch_up(partition, 2)
    assert partition.high_watermark == 1
    assert _values(partition, 2) == ["b"]


def test_an_eligible_leader_replica_takes_over_when_the_in_sync_set_is_empty() -> None:
    partition = ReplicatedPartition(3, 2)
    partition.produce("a")
    _catch_up(partition, 1, 2)
    partition.crash(2)
    partition.crash(1)
    partition.crash(0)
    assert [partition.leader, partition.isr, partition.elr] == [None, [], [1, 0]]
    partition.restart(2)
    assert partition.leader is None, "replica 2 left while others could still commit"
    partition.restart(1)
    assert partition.leader == 1
    assert _values(partition, 1) == ["a"]


@given(_steps_strategy())
def test_confirmed_records_survive_any_order_of_crashes_restarts_and_slow_followers(
    steps: list[tuple[str, int]],
) -> None:
    partition = ReplicatedPartition(3, 2)
    confirmed: list[str] = []
    for index, (action, id) in enumerate(steps):
        if action == "produce":
            partition.produce(str(index))
        elif action == "replicate":
            partition.replicate(id)
        elif action == "drop_lagging":
            partition.drop_lagging(id)
        elif action == "crash":
            partition.crash(id)
        else:
            partition.restart(id)
        leader = partition.leader
        if leader is None:
            continue
        log = _values(partition, leader)
        assert log[: len(confirmed)] == confirmed
        confirmed.extend(log[len(confirmed) : partition.high_watermark])
