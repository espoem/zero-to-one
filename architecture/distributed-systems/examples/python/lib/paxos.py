"""Module 06: Paxos acceptor prepare/accept phases and flexible quorums.

Port of ``examples/lib/paxos.ts`` for the distributed-systems track.
"""

from __future__ import annotations

from collections.abc import Iterable, Sequence
from dataclasses import dataclass


@dataclass
class AcceptorState:
    promised_num: int = 0
    accepted_num: int = 0
    accepted_val: str | None = None


@dataclass(frozen=True)
class PrepareResult:
    ok: bool
    max_val: str | None
    max_num: int


class PaxosCluster:
    """Single-decree Paxos acceptors with Phase 1 (prepare) and Phase 2 (accept)."""

    def __init__(self, count: int = 3) -> None:
        self.acceptors: list[AcceptorState] = [AcceptorState() for _ in range(count)]

    @property
    def _quorum(self) -> int:
        return len(self.acceptors) // 2 + 1

    def prepare(self, proposal_num: int, acceptor_indices: Sequence[int]) -> PrepareResult:
        promises = 0
        max_val: str | None = None
        max_num = 0
        for idx in acceptor_indices:
            a = self.acceptors[idx]
            if proposal_num > a.promised_num:
                a.promised_num = proposal_num
                promises += 1
                if a.accepted_num > max_num:
                    max_num = a.accepted_num
                    max_val = a.accepted_val
        return PrepareResult(ok=promises >= self._quorum, max_val=max_val, max_num=max_num)

    def accept(self, proposal_num: int, val: str, acceptor_indices: Sequence[int]) -> bool:
        accepted = 0
        for idx in acceptor_indices:
            a = self.acceptors[idx]
            if proposal_num >= a.promised_num:
                a.promised_num = proposal_num
                a.accepted_num = proposal_num
                a.accepted_val = val
                accepted += 1
        return accepted >= self._quorum


def validate_flexible_quorums(q1: Iterable[int], q2: Iterable[int]) -> bool:
    """Return True iff Phase 1 quorum q1 intersects Phase 2 quorum q2."""
    q2_set = set(q2)
    return any(node in q2_set for node in q1)
