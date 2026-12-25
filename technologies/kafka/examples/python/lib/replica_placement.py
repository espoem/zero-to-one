from collections.abc import Sequence
from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class Broker:
    id: int
    rack: str


def place_replicas(
    brokers: Sequence[Broker],
    partitions: int,
    replication_factor: int,
) -> list[list[int]]:
    """Spreads the replicas of each partition over racks first and over brokers second.

    The first replica of a list is the preferred leader.
    """
    if replication_factor > len(brokers):
        raise ValueError(f"{replication_factor} replicas need as many brokers")
    grouped: dict[str, list[Broker]] = {}
    for broker in brokers:
        grouped.setdefault(broker.rack, []).append(broker)
    racks = list(grouped.values())
    assignment: list[list[int]] = []
    for partition in range(partitions):
        turn = partition // len(racks)
        replicas: list[int] = []
        step = 0
        while len(replicas) < replication_factor:
            rack = racks[(partition + step) % len(racks)]
            start = (turn + step) % len(rack)
            in_turn = rack[start:] + rack[:start]
            free = [broker.id for broker in in_turn if broker.id not in replicas]
            replicas.extend(free[:1])
            step += 1
        assignment.append(replicas)
    return assignment


def survives_rack_loss(
    brokers: Sequence[Broker],
    assignment: Sequence[Sequence[int]],
    min_in_sync: int,
) -> bool:
    """Can every partition still accept writes with `acks=all` after the loss of any one rack?"""
    rack_of = {broker.id: broker.rack for broker in brokers}
    return all(
        all(
            sum(1 for broker_id in replicas if rack_of.get(broker_id) != lost) >= min_in_sync
            for replicas in assignment
        )
        for lost in set(rack_of.values())
    )
