from collections.abc import Sequence
from dataclasses import dataclass
from typing import Literal

Broker = Literal["waiting", "stopped", "catching-up", "done"]


@dataclass(frozen=True, slots=True)
class PartitionPlan:
    replicas: tuple[int, ...]
    min_in_sync: int


class RollingRestart:
    """Chooses which broker may stop next, so that every partition keeps accepting writes."""

    def __init__(self, partitions: Sequence[PartitionPlan]) -> None:
        self._partitions = list(partitions)
        ids = {replica for partition in partitions for replica in partition.replicas}
        self._brokers: dict[int, Broker] = {broker_id: "waiting" for broker_id in sorted(ids)}

    def in_sync(self, partition: PartitionPlan) -> int:
        """The replicas that have all committed records."""
        return sum(1 for broker_id in partition.replicas if self._is_in_sync(broker_id))

    def next(self) -> int | None:
        """A broker that may stop now, or `None` if the operator must wait or all is done."""
        for broker_id, state in self._brokers.items():
            if state == "waiting" and self._may_stop(broker_id):
                return broker_id
        return None

    def stop(self, broker_id: int) -> bool:
        if self._brokers.get(broker_id) != "waiting" or not self._may_stop(broker_id):
            return False
        self._brokers[broker_id] = "stopped"
        return True

    def start(self, broker_id: int) -> None:
        if self._brokers.get(broker_id) == "stopped":
            self._brokers[broker_id] = "catching-up"

    def caught_up(self, broker_id: int) -> None:
        if self._brokers.get(broker_id) == "catching-up":
            self._brokers[broker_id] = "done"

    @property
    def finished(self) -> bool:
        return all(state == "done" for state in self._brokers.values())

    def _is_in_sync(self, broker_id: int) -> bool:
        state = self._brokers.get(broker_id)
        return state in ("waiting", "done")

    def _may_stop(self, broker_id: int) -> bool:
        return all(
            broker_id not in partition.replicas
            or self.in_sync(partition) == len(partition.replicas) > partition.min_in_sync
            for partition in self._partitions
        )
