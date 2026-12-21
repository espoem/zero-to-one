"""Module 05: ABD register quorum replication with read-repair.

Port of ``examples/lib/replication-quorums.ts`` for the distributed-systems
track.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass


@dataclass
class ReplicaCell:
    version: int
    val: int


class AbdRegister:
    """ABD single-writer quorum register with read-repair writes."""

    def __init__(self, replicas_count: int = 3) -> None:
        self.N = replicas_count
        self.R = replicas_count // 2 + 1  # majority
        self.W = replicas_count // 2 + 1  # majority
        self.replicas: list[ReplicaCell] = [ReplicaCell(0, 0) for _ in range(replicas_count)]

    def write(self, new_val: int, quorum_indices: Sequence[int]) -> int:
        """Write ``new_val`` to ``quorum_indices``, returning the new version."""
        max_ver = 0
        for idx in quorum_indices:
            if self.replicas[idx].version > max_ver:
                max_ver = self.replicas[idx].version
        next_ver = max_ver + 1
        for idx in quorum_indices:
            self.replicas[idx].version = next_ver
            self.replicas[idx].val = new_val
        return next_ver

    def read_with_repair(self, read_quorum: Sequence[int], repair_quorum: Sequence[int]) -> int:
        """Read highest version from ``read_quorum`` and write it back to repair quorum."""
        max_ver = -1
        max_val = 0
        for idx in read_quorum:
            if self.replicas[idx].version > max_ver:
                max_ver = self.replicas[idx].version
                max_val = self.replicas[idx].val
        for idx in repair_quorum:
            if self.replicas[idx].version < max_ver:
                self.replicas[idx].version = max_ver
                self.replicas[idx].val = max_val
        return max_val

    def read_naive(self, read_quorum: Sequence[int]) -> int:
        """Read highest version without repairing, vulnerable to stale regression."""
        max_ver = -1
        max_val = 0
        for idx in read_quorum:
            if self.replicas[idx].version > max_ver:
                max_ver = self.replicas[idx].version
                max_val = self.replicas[idx].val
        return max_val


class ChainReplication:
    """Linearizable chain replication model (head -> middle -> tail)."""

    def __init__(self, chain_length: int = 3) -> None:
        self._nodes: list[int] = [0] * chain_length

    def write(self, val: int) -> bool:
        for i in range(len(self._nodes)):
            self._nodes[i] = val
        return True

    def read_tail(self) -> int:
        return self._nodes[-1]
