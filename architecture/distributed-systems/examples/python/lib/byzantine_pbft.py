"""Module 13: PBFT voting thresholds and Byzantine fault tolerance bound.

Port of ``examples/lib/byzantine-pbft.ts`` for the distributed-systems track.
"""

from __future__ import annotations


def can_tolerate_byzantine(N: int, f: int) -> bool:
    """Return True iff N nodes tolerate f Byzantine/crash faults (N >= 3f + 1)."""
    honest_respondents = N - 2 * f
    return honest_respondents > f


class PbftNode:
    """PBFT three-phase (`pre-prepare`, `prepare`, `commit`) state machine for one sequence number."""

    def __init__(self, id: int, total_nodes: int = 4) -> None:
        self.id = id
        self.N = total_nodes
        self.f = (total_nodes - 1) // 3
        self._accepted: tuple[int, int, str] | None = None
        # The first vote of each node counts. Votes may come before the pre-prepare.
        self._prepare_votes: dict[int, str] = {}
        self._commit_votes: dict[int, str] = {}

    def handle_pre_prepare(self, view: int, seq: int, digest: str) -> bool:
        """Accept one digest for the slot. A second digest for the same slot is refused."""
        if view < 0 or seq < 0 or not digest:
            return False
        if self._accepted is None:
            self._accepted = (view, seq, digest)
        return self._accepted == (view, seq, digest)

    def handle_prepare(self, from_node: int, digest: str) -> bool:
        self._prepare_votes.setdefault(from_node, digest)
        return self.prepared

    def handle_commit(self, from_node: int, digest: str) -> bool:
        self._commit_votes.setdefault(from_node, digest)
        return self.committed

    @property
    def prepared(self) -> bool:
        """The pre-prepare, which is the vote of the primary, and 2f matching prepares of backups."""
        if self._accepted is None:
            return False
        view, _, digest = self._accepted
        primary = view % self.N
        votes = [n for n, voted in self._prepare_votes.items() if n != primary and voted == digest]
        return len(votes) >= 2 * self.f

    @property
    def committed(self) -> bool:
        """Prepared and 2f + 1 matching commits."""
        if self._accepted is None:
            return False
        digest = self._accepted[2]
        votes = [n for n, voted in self._commit_votes.items() if voted == digest]
        return self.prepared and len(votes) >= 2 * self.f + 1
