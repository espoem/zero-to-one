from hypothesis import assume, given
from hypothesis import strategies as st

from lib.replica_placement import Broker, place_replicas, survives_rack_loss


def _zones(*sizes: int) -> list[Broker]:
    racks = [f"zone-{zone}" for zone, size in enumerate(sizes) for _ in range(size)]
    return [Broker(id=broker_id, rack=rack) for broker_id, rack in enumerate(racks)]


def test_three_zones_survive_the_loss_of_one_two_zones_do_not() -> None:
    three = _zones(2, 2, 2)
    assert survives_rack_loss(three, place_replicas(three, 12, 3), 2) is True
    two = _zones(3, 3)
    assert survives_rack_loss(two, place_replicas(two, 12, 3), 2) is False


def test_a_small_zone_gets_as_many_replicas_as_a_large_one() -> None:
    load: dict[int, int] = {}
    for replicas in place_replicas(_zones(4, 4, 1), 40, 3):
        for broker_id in replicas:
            load[broker_id] = load.get(broker_id, 0) + 1
    assert load.get(8) == 40, "the only broker of the third zone holds every partition"
    assert load.get(0) == 10


def test_in_equal_zones_every_broker_leads_equally_often() -> None:
    leaders = [replicas[0] for replicas in place_replicas(_zones(3, 3, 3), 9, 3)]
    assert len(set(leaders)) == 9


@given(
    sizes=st.lists(st.integers(min_value=1, max_value=4), min_size=1, max_size=4),
    partitions=st.integers(min_value=1, max_value=20),
    factor=st.integers(min_value=1, max_value=4),
)
def test_no_broker_holds_two_replicas_of_a_partition_and_zones_are_used_evenly(
    sizes: list[int],
    partitions: int,
    factor: int,
) -> None:
    brokers = _zones(*sizes)
    assume(factor <= len(brokers))
    for replicas in place_replicas(brokers, partitions, factor):
        assert len(set(replicas)) == factor
        racks = {brokers[broker_id].rack for broker_id in replicas}
        assert len(racks) == min(factor, len(sizes))
