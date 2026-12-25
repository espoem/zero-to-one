from hypothesis import given
from hypothesis import strategies as st

from lib.rolling_restart import PartitionPlan, RollingRestart


def test_the_next_broker_stops_only_after_the_last_one_has_caught_up() -> None:
    restart = RollingRestart([PartitionPlan(replicas=(1, 2, 3), min_in_sync=2)])
    assert restart.stop(1) is True
    assert restart.next() is None
    restart.start(1)
    assert restart.next() is None, "the broker runs, but its copy is old"
    restart.caught_up(1)
    assert restart.next() == 2


def test_a_second_broker_waits_even_if_the_minimum_would_allow_it() -> None:
    restart = RollingRestart([PartitionPlan(replicas=(1, 2, 3), min_in_sync=1)])
    restart.stop(1)
    assert restart.next() is None


def test_a_partition_without_a_spare_replica_blocks_the_restart() -> None:
    restart = RollingRestart(
        [
            PartitionPlan(replicas=(1, 2, 3), min_in_sync=2),
            PartitionPlan(replicas=(2, 3), min_in_sync=2),
        ]
    )
    assert restart.stop(2) is False
    assert restart.next() == 1, "only broker 1 holds no such partition"


@st.composite
def partition_strategy(draw: st.DrawFn) -> PartitionPlan:
    replicas = draw(
        st.lists(st.integers(min_value=1, max_value=6), min_size=2, max_size=4, unique=True)
    )
    min_in_sync = draw(st.integers(min_value=1, max_value=len(replicas) - 1))
    return PartitionPlan(replicas=tuple(replicas), min_in_sync=min_in_sync)


@given(st.lists(partition_strategy(), min_size=1, max_size=8))
def test_a_restart_never_leaves_a_partition_below_its_minimum_and_always_finishes(
    partitions: list[PartitionPlan],
) -> None:
    restart = RollingRestart(partitions)
    while not restart.finished:
        stopped: list[int] = []
        while (broker_id := restart.next()) is not None:
            assert restart.stop(broker_id)
            stopped.append(broker_id)
            for plan in partitions:
                assert restart.in_sync(plan) >= plan.min_in_sync
        assert len(stopped) > 0, "some broker can always stop"
        for broker_id in stopped:
            restart.start(broker_id)
            restart.caught_up(broker_id)
