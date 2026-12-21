"""Module 01 support: Two Generals simulation and CAP partition model."""

from __future__ import annotations

import random
from collections.abc import Callable, Sequence
from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class TwoGeneralsResult:
    agreed: bool
    rounds_used: int
    total_acks: int


def simulate_two_generals(
    max_rounds: int,
    packet_drop_rate: float,
    random_fn: Callable[[], float] | None = None,
) -> TwoGeneralsResult:
    """Simulate the unreliable-channel acknowledgement chain of the Two Generals problem."""
    if random_fn is None:
        random_fn = random.random
    g1_confirmed = False
    g2_confirmed = False
    rounds = 0
    total_acks = 0

    for r in range(1, max_rounds + 1):
        rounds = r
        if random_fn() >= packet_drop_rate:
            total_acks += 1
            if random_fn() >= packet_drop_rate:
                g1_confirmed = True
                if random_fn() >= packet_drop_rate:
                    g2_confirmed = True
                    break
    return TwoGeneralsResult(
        agreed=g1_confirmed and g2_confirmed,
        rounds_used=rounds,
        total_acks=total_acks,
    )


@dataclass(slots=True)
class _NodeState:
    val: int = 0
    partition: int = 1


class PartitionedKVStore:
    """Gilbert-Lynch CAP trade-off simulation with CP and AP write modes."""

    def __init__(self, node_ids: Sequence[str]) -> None:
        self._nodes: dict[str, _NodeState] = {node_id: _NodeState() for node_id in node_ids}

    def set_partition(self, node_id: str, partition_id: int) -> None:
        node = self._nodes.get(node_id)
        if node is not None:
            node.partition = partition_id

    def write_cp(self, node_id: str, val: int) -> bool:
        node = self._nodes.get(node_id)
        if node is None:
            return False
        count_in_partition = sum(
            1 for candidate in self._nodes.values() if candidate.partition == node.partition
        )
        majority = len(self._nodes) // 2 + 1
        if count_in_partition >= majority:
            for candidate in self._nodes.values():
                if candidate.partition == node.partition:
                    candidate.val = val
            return True
        return False

    def write_ap(self, node_id: str, val: int) -> bool:
        node = self._nodes.get(node_id)
        if node is None:
            return False
        for candidate in self._nodes.values():
            if candidate.partition == node.partition:
                candidate.val = val
        return True

    def read(self, node_id: str) -> int:
        node = self._nodes.get(node_id)
        return 0 if node is None else node.val
