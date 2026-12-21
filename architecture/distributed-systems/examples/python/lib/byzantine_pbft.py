"""Module 13: PBFT voting thresholds and Byzantine fault tolerance bound.

Port of ``examples/lib/byzantine-pbft.ts`` for the distributed-systems track.
"""

from __future__ import annotations


def can_tolerate_byzantine(N: int, f: int) -> bool:
    """Return True iff N nodes tolerate f Byzantine/crash faults (N >= 3f + 1)."""
    honest_respondents = N - 2 * f
    return honest_respondents > f


class PbftNode:
    """PBFT three-phase (`pre-prepare`, `prepare`, `commit`) state machine."""

    def __init__(self, id: int, total_nodes: int = 4) -> None:
        self.id = id
        self.N = total_nodes
        self.f = (total_nodes - 1) // 3
        self.prepared = False
        self.committed = False
        self._prepare_votes: set[int] = set()
        self._commit_votes: set[int] = set()

    def handle_pre_prepare(self, view: int, seq: int, digest: str) -> bool:
        return view >= 0 and seq >= 0 and len(digest) > 0

    def handle_prepare(self, from_node: int, digest: str, expected_digest: str) -> bool:
        if digest != expected_digest:
            return False
        self._prepare_votes.add(from_node)
        if len(self._prepare_votes) >= 2 * self.f:
            self.prepared = True
        return self.prepared

    def handle_commit(self, from_node: int, digest: str, expected_digest: str) -> bool:
        if digest != expected_digest:
            return False
        self._commit_votes.add(from_node)
        if len(self._commit_votes) >= 2 * self.f + 1:
            self.committed = True
        return self.committed
