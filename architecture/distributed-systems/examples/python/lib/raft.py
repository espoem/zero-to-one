"""Module 07: Raft request-vote, election and log replication server model.

Port of ``examples/lib/raft.ts`` for the distributed-systems track.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from typing import Literal

RaftState = Literal["FOLLOWER", "CANDIDATE", "LEADER"]


@dataclass(frozen=True)
class RaftLogEntry:
    term: int
    index: int
    cmd: str


@dataclass(frozen=True)
class ElectionRequest:
    term: int
    last_log_index: int
    last_log_term: int


class RaftServer:
    """Single Raft server with election and AppendEntries logic."""

    def __init__(self, id: int) -> None:
        self.id = id
        self.current_term = 0
        self.voted_for: int | None = None
        self.log: list[RaftLogEntry] = [RaftLogEntry(term=0, index=0, cmd="__INIT__")]
        self.commit_index = 0
        self.last_applied = 0
        self.state: RaftState = "FOLLOWER"
        self.votes_received: set[int] = set()

    @property
    def last_log(self) -> RaftLogEntry:
        return self.log[-1]

    def start_election(self) -> ElectionRequest:
        self.state = "CANDIDATE"
        self.current_term += 1
        self.voted_for = self.id
        self.votes_received.clear()
        self.votes_received.add(self.id)
        return ElectionRequest(
            term=self.current_term,
            last_log_index=self.last_log.index,
            last_log_term=self.last_log.term,
        )

    def handle_request_vote(
        self,
        candidate_id: int,
        candidate_term: int,
        candidate_last_index: int,
        candidate_last_term: int,
    ) -> bool:
        if candidate_term > self.current_term:
            self.current_term = candidate_term
            self.state = "FOLLOWER"
            self.voted_for = None
        if candidate_term < self.current_term:
            return False
        my_last = self.last_log
        is_up_to_date = candidate_last_term > my_last.term or (
            candidate_last_term == my_last.term and candidate_last_index >= my_last.index
        )
        if (self.voted_for is None or self.voted_for == candidate_id) and is_up_to_date:
            self.voted_for = candidate_id
            return True
        return False

    def record_vote(self, voter_id: int, granted: bool, cluster_size: int) -> bool:
        if self.state != "CANDIDATE":
            return False
        if granted:
            self.votes_received.add(voter_id)
            majority = cluster_size // 2 + 1
            if len(self.votes_received) >= majority:
                self.state = "LEADER"
                return True
        return False

    def replicate_command(self, cmd: str) -> RaftLogEntry:
        if self.state != "LEADER":
            raise RuntimeError("Not leader")
        entry = RaftLogEntry(term=self.current_term, index=self.last_log.index + 1, cmd=cmd)
        self.log.append(entry)
        return entry

    def handle_append_entries(
        self,
        term: int,
        prev_log_index: int,
        prev_log_term: int,
        entries: Sequence[RaftLogEntry],
        leader_commit: int,
    ) -> bool:
        if term > self.current_term:
            self.current_term = term
            self.state = "FOLLOWER"
            self.voted_for = None
        if term < self.current_term:
            return False
        # A candidate learns that this term already has a leader.
        if self.state == "CANDIDATE":
            self.state = "FOLLOWER"
        if (
            prev_log_index < 0
            or len(self.log) <= prev_log_index
            or self.log[prev_log_index].term != prev_log_term
        ):
            return False
        insert_idx = prev_log_index + 1
        for entry in entries:
            if insert_idx < len(self.log):
                if self.log[insert_idx].term != entry.term:
                    self.log = self.log[:insert_idx]
                    self.log.append(entry)
            else:
                self.log.append(entry)
            insert_idx += 1
        # Entries after the last new one are not verified. They may come from an old leader.
        last_new_index = prev_log_index + len(entries)
        self.commit_index = max(self.commit_index, min(leader_commit, last_new_index))
        return True
