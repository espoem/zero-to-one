"""Tests for Module 07 algorithm marker: RAFT_REQUEST_VOTE."""

from __future__ import annotations

from hypothesis import given, settings
from hypothesis import strategies as st

from lib.raft import (
    ElectionRequest,
    RaftLogEntry,
    RaftServer,
)


def _state(server: RaftServer) -> str:
    return server.state


def test_raft_election_safety_single_leader_per_term() -> None:
    cluster = [RaftServer(0), RaftServer(1), RaftServer(2)]
    req = cluster[0].start_election()
    assert _state(cluster[0]) == "CANDIDATE"
    assert req == ElectionRequest(1, 0, 0)

    v1 = cluster[1].handle_request_vote(0, req.term, req.last_log_index, req.last_log_term)
    assert v1 is True
    won = cluster[0].record_vote(1, v1, len(cluster))
    assert won is True
    assert _state(cluster[0]) == "LEADER"

    # Node 2 tries to become leader in the same term; both voters already voted.
    assert cluster[0].handle_request_vote(2, 1, 0, 0) is False
    assert cluster[1].handle_request_vote(2, 1, 0, 0) is False
    leaders = [s for s in cluster if s.state == "LEADER" and s.current_term == 1]
    assert len(leaders) == 1


def test_raft_log_matching_truncates_conflicting_suffix() -> None:
    leader = RaftServer(0)
    follower = RaftServer(1)
    leader.current_term = 2
    leader.state = "LEADER"
    leader.log = [
        RaftLogEntry(0, 0, "__INIT__"),
        RaftLogEntry(1, 1, "set x=1"),
        RaftLogEntry(2, 2, "set x=2"),
    ]
    follower.current_term = 2
    follower.log = [
        RaftLogEntry(0, 0, "__INIT__"),
        RaftLogEntry(1, 1, "set x=1"),
        RaftLogEntry(1, 2, "set x=CONFLICT"),
    ]
    assert follower.handle_append_entries(2, 1, 1, [leader.log[2]], 2) is True
    assert follower.log[2] == RaftLogEntry(2, 2, "set x=2")
    assert follower.commit_index == 2


def test_raft_voting_restriction_rejects_stale_higher_term_candidate() -> None:
    s0 = RaftServer(0)
    s1 = RaftServer(1)
    s0.log.append(RaftLogEntry(2, 5, "cmd5"))
    s0.current_term = 2
    s1.log.append(RaftLogEntry(1, 2, "cmd2"))
    s1.current_term = 3
    assert s0.handle_request_vote(1, s1.current_term, 2, 1) is False
    assert s0.current_term == 3
    assert s0.voted_for is None
    assert _state(s0) == "FOLLOWER"


def test_raft_request_vote_negative_and_edge_cases() -> None:
    server = RaftServer(0)
    # Stale term is rejected without changing state.
    assert server.handle_request_vote(1, -1, 0, 0) is False
    assert server.current_term == 0

    # Empty log / equal log accepts the first candidate, idempotent repeat.
    assert server.handle_request_vote(1, 0, 0, 0) is True
    assert server.voted_for == 1
    assert server.handle_request_vote(1, 0, 0, 0) is True
    assert server.handle_request_vote(2, 0, 0, 0) is False
    assert server.voted_for == 1

    # Higher term resets vote and can be granted to a different candidate.
    assert server.handle_request_vote(2, 1, 0, 0) is True
    assert server.voted_for == 2
    assert server.current_term == 1

    # Candidate log behind by term or by index is rejected.
    server.log = [
        RaftLogEntry(0, 0, "__INIT__"),
        RaftLogEntry(2, 1, "a"),
        RaftLogEntry(2, 2, "b"),
    ]
    assert server.handle_request_vote(3, 2, 2, 1) is False
    assert server.current_term == 2
    assert server.voted_for is None
    assert server.handle_request_vote(3, 2, 1, 2) is False
    assert server.voted_for is None
    assert server.handle_request_vote(3, 2, 2, 2) is True
    assert server.voted_for == 3


def test_raft_record_vote_and_replication_edges() -> None:
    leader = RaftServer(0)
    # record_vote ignored outside CANDIDATE
    assert leader.record_vote(1, True, 3) is False
    req = leader.start_election()
    assert req.term == 1
    assert leader.votes_received == {0}
    assert leader.record_vote(1, False, 3) is False
    assert _state(leader) == "CANDIDATE"
    # Duplicate voter does not double-count: self + node1 => 2 of 5 needs 3.
    assert leader.record_vote(1, True, 5) is False
    assert leader.record_vote(1, True, 5) is False
    assert leader.record_vote(2, True, 5) is True
    assert _state(leader) == "LEADER"
    # Once leader, further record_vote calls return false and keep state.
    assert leader.record_vote(3, True, 5) is False
    assert _state(leader) == "LEADER"

    entry = leader.replicate_command("set a=1")
    assert entry == RaftLogEntry(1, 1, "set a=1")
    assert leader.last_log == entry

    follower = RaftServer(1)
    try:
        follower.replicate_command("nope")
    except RuntimeError as exc:
        assert str(exc) == "Not leader"
    else:  # pragma: no cover
        raise AssertionError("replicate_command should reject followers")


def test_raft_commits_only_entries_that_the_leader_verified() -> None:
    follower = RaftServer(1)
    stale = [RaftLogEntry(1, 1, "a"), RaftLogEntry(1, 2, "stale")]
    assert follower.handle_append_entries(1, 0, 0, stale, 0) is True

    # A heartbeat of the leader of term 2, which has another entry at index 2.
    assert follower.handle_append_entries(2, 1, 1, [], 2) is True
    assert follower.commit_index == 1


def test_raft_candidate_steps_down_for_the_leader_of_its_term() -> None:
    candidate = RaftServer(1)
    candidate.start_election()
    assert candidate.handle_append_entries(1, 0, 0, [], 0) is True
    assert _state(candidate) == "FOLLOWER"


def test_raft_append_entries_edges() -> None:
    server = RaftServer(1)
    entries = [RaftLogEntry(1, 1, "a"), RaftLogEntry(1, 2, "b")]
    # Higher term steps down, but mismatched prevLogTerm still rejects.
    assert server.handle_append_entries(2, 0, 1, entries, 1) is False
    assert server.current_term == 2
    assert _state(server) == "FOLLOWER"

    # Stale term rejected without changing log.
    assert server.handle_append_entries(1, 0, 0, entries, 1) is False
    assert len(server.log) == 1

    # Valid append at index 1, commit clamped to last log index.
    assert server.handle_append_entries(2, 0, 0, entries, 99) is True
    assert server.commit_index == 2
    assert server.last_log == RaftLogEntry(1, 2, "b")

    # Same-term existing entry is left untouched (baseline behavior).
    dup = [RaftLogEntry(1, 1, "DIFFERENT-CMD")]
    assert server.handle_append_entries(2, 0, 0, dup, 0) is True
    assert server.log[1] == RaftLogEntry(1, 1, "a")

    # Empty entries still updates commit index and returns true on matching prev.
    assert server.handle_append_entries(2, 2, 1, [], 1) is True
    assert server.commit_index == 2
    assert server.handle_append_entries(2, 5, 1, [], 5) is False
    assert server.handle_append_entries(2, 0, 0, [RaftLogEntry(3, 1, "c")], 1) is True
    assert server.log[1] == RaftLogEntry(3, 1, "c")
    assert len(server.log) == 2  # conflicting suffix truncated


@given(
    log_terms=st.lists(st.integers(0, 3), max_size=4),
    calls=st.lists(
        st.tuples(st.integers(0, 4), st.integers(0, 4), st.integers(-3, 5), st.integers(0, 4)),
        max_size=15,
    ),
)
@settings(max_examples=150, deadline=None)
def test_raft_request_vote_property(
    log_terms: list[int], calls: list[tuple[int, int, int, int]]
) -> None:
    server = RaftServer(0)
    server.log = [RaftLogEntry(0, 0, "__INIT__")] + [
        RaftLogEntry(term=t, index=i + 1, cmd=f"c{i}") for i, t in enumerate(log_terms)
    ]
    current_term = 0
    voted_for: int | None = None
    votes_by_term: dict[int, int] = {}
    my_last = server.log[-1]
    for candidate_id, candidate_term, cand_last_idx, cand_last_term in calls:
        expected = False
        if candidate_term > current_term:
            current_term = candidate_term
            voted_for = None
        if candidate_term >= current_term:
            is_up_to_date = cand_last_term > my_last.term or (
                cand_last_term == my_last.term and cand_last_idx >= my_last.index
            )
            if (voted_for is None or voted_for == candidate_id) and is_up_to_date:
                voted_for = candidate_id
                expected = True
        got = server.handle_request_vote(
            candidate_id, candidate_term, cand_last_idx, cand_last_term
        )
        assert got == expected
        assert server.current_term == current_term
        assert server.voted_for == voted_for
        assert _state(server) == "FOLLOWER"
        if got:
            existing = votes_by_term.get(server.current_term)
            assert existing is None or existing == candidate_id
            votes_by_term[server.current_term] = candidate_id


@given(
    records=st.lists(
        st.tuples(
            st.integers(0, 3),
            st.integers(-1, 5),
            st.integers(0, 3),
            st.lists(st.tuples(st.integers(0, 3), st.integers(0, 3)), max_size=3),
            st.integers(0, 6),
        ),
        max_size=6,
    )
)
@settings(max_examples=120, deadline=None)
def test_raft_append_entries_property_matches_oracle(
    records: list[tuple[int, int, int, list[tuple[int, int]], int]],
) -> None:
    server = RaftServer(0)
    oracle_log: list[tuple[int, str]] = [(0, "__INIT__")]
    oracle_term = 0
    oracle_commit = 0
    for term, prev_idx, prev_term, entry_specs, leader_commit in records:
        entries = [
            RaftLogEntry(t, prev_idx + 1 + j, f"e{c}") for j, (t, c) in enumerate(entry_specs)
        ]
        if term > oracle_term:
            oracle_term = term
        if term < oracle_term:
            expected = False
        elif prev_idx < 0 or prev_idx >= len(oracle_log) or oracle_log[prev_idx][0] != prev_term:
            expected = False
        else:
            expected = True
            insert_idx = prev_idx + 1
            for entry in entries:
                if insert_idx < len(oracle_log):
                    if oracle_log[insert_idx][0] != entry.term:
                        oracle_log = oracle_log[:insert_idx]
                        oracle_log.append((entry.term, entry.cmd))
                else:
                    oracle_log.append((entry.term, entry.cmd))
                insert_idx += 1
            oracle_commit = max(oracle_commit, min(leader_commit, prev_idx + len(entries)))
        got = server.handle_append_entries(term, prev_idx, prev_term, entries, leader_commit)
        assert got == expected
        assert server.current_term == oracle_term
        assert [(e.term, e.cmd) for e in server.log] == oracle_log
        assert server.commit_index == oracle_commit


@given(
    cluster_size=st.integers(1, 9),
    voters=st.lists(
        st.tuples(st.integers(0, 8), st.booleans()),
        max_size=12,
    ),
)
@settings(max_examples=120, deadline=None)
def test_raft_record_vote_property(cluster_size: int, voters: list[tuple[int, bool]]) -> None:
    server = RaftServer(0)
    req = server.start_election()
    assert req.term == 1
    assert _state(server) == "CANDIDATE"
    seen = {0}
    majority = cluster_size // 2 + 1
    for voter, granted in voters:
        before: str = _state(server)
        won = server.record_vote(voter, granted, cluster_size)
        if before != "CANDIDATE":
            assert won is False
            assert _state(server) == "LEADER"
        elif granted:
            seen.add(voter)
            if len(seen) >= majority:
                assert won is True
                assert _state(server) == "LEADER"
            else:
                assert won is False
                assert _state(server) == "CANDIDATE"
        else:
            assert won is False
            assert _state(server) == "CANDIDATE"
