"""Tests for Module 06 algorithm marker: PAXOS_PREPARE_ACCEPT."""

from __future__ import annotations

from itertools import combinations

import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

from lib.paxos import (
    AcceptorState,
    PaxosCluster,
    PrepareResult,
    validate_flexible_quorums,
)


def test_paxos_single_decree_agreement() -> None:
    cluster = PaxosCluster(3)
    p1 = cluster.prepare(1, [0, 1])
    assert p1 == PrepareResult(ok=True, max_val=None, max_num=0)
    assert cluster.accept(1, "ValueA", [0, 1]) is True

    p2 = cluster.prepare(2, [1, 2])
    assert p2.ok is True
    assert p2.max_val == "ValueA"
    assert p2.max_num == 1

    chosen_val = p2.max_val if p2.max_val is not None else "ValueB"
    assert chosen_val == "ValueA"
    assert cluster.accept(2, chosen_val, [1, 2]) is True
    assert [a.accepted_val for a in cluster.acceptors] == ["ValueA", "ValueA", "ValueA"]


def test_flexible_paxos_quorum_validation() -> None:
    assert validate_flexible_quorums({0, 1, 2, 3, 4}, {4, 5}) is True
    assert validate_flexible_quorums({0, 1, 2}, {5}) is False
    assert validate_flexible_quorums(set(), {1}) is False
    assert validate_flexible_quorums({1}, set()) is False


def test_paxos_edges_and_negative_cases() -> None:
    cluster = PaxosCluster(4)  # quorum = 3
    r = cluster.prepare(5, [0, 1])
    assert r.ok is False
    assert cluster.acceptors[0].promised_num == 5
    assert cluster.acceptors[1].promised_num == 5
    assert cluster.acceptors[2].promised_num == 0

    # A lower ballot cannot promise already-promised acceptors 0 and 1; only
    # acceptor 2 promises, so the quorum of 3 is not reached.
    r2 = cluster.prepare(4, [0, 1, 2])
    assert r2.ok is False
    assert cluster.acceptors[2].promised_num == 4

    # Empty quorum never succeeds.
    assert cluster.prepare(9, []).ok is False
    assert cluster.accept(9, "X", []) is False

    # Accept below promised value is rejected on that acceptor.
    c3 = PaxosCluster(3)
    assert c3.accept(2, "V", [0, 1]) is True
    assert c3.prepare(2, [0]).ok is False
    assert c3.accept(1, "OLD", [0, 1]) is False
    assert c3.acceptors[0].accepted_val == "V"

    # Duplicate indices in accept count per occurrence (baseline behavior).
    c4 = PaxosCluster(3)
    assert c4.accept(1, "D", [0, 0]) is True
    assert c4.acceptors[0].accepted_val == "D"

    # Ties on accepted_num resolve to the first visited acceptor.
    c5 = PaxosCluster(3)
    assert c5.accept(1, "A", [0]) is False  # single acceptor below quorum
    assert c5.accept(1, "B", [1]) is False
    assert c5.acceptors[0].accepted_val == "A"
    assert c5.acceptors[1].accepted_val == "B"
    assert c5.prepare(2, [0, 1]).max_val == "A"
    c6 = PaxosCluster(3)
    assert c6.accept(1, "A", [0]) is False
    assert c6.accept(1, "B", [1]) is False
    assert c6.prepare(2, [1, 0]).max_val == "B"

    # Single acceptor cluster quorum is 1.
    c1 = PaxosCluster(1)
    assert c1.prepare(1, [0]).ok is True
    assert c1.accept(1, "only", [0]) is True
    assert c1.acceptors[0] == AcceptorState(1, 1, "only")


def _majority_subsets(n: int) -> list[tuple[int, ...]]:
    r = n // 2 + 1
    return list(combinations(range(n), r))


@pytest.mark.parametrize("n", [3, 5])
def test_paxos_protocol_safety_property(n: int) -> None:
    quorums = _majority_subsets(n)
    ballot = st.tuples(
        st.sampled_from(quorums),
        st.sampled_from(quorums),
        st.booleans(),
    )

    @given(ballots=st.lists(ballot, min_size=1, max_size=8))
    @settings(max_examples=80, deadline=None)
    def check(ballots: list[tuple[tuple[int, ...], tuple[int, ...], bool]]) -> None:
        cluster = PaxosCluster(n)
        chosen: set[str] = set()
        for proposal_num, (q1, q2, propose_one) in enumerate(ballots, start=1):
            prep = cluster.prepare(proposal_num, list(q1))
            if not prep.ok:
                continue
            if prep.max_val is not None:
                if chosen:
                    assert prep.max_val in chosen
                val = prep.max_val
            else:
                val = "A" if propose_one else "B"
            if cluster.accept(proposal_num, val, list(q2)):
                chosen.add(val)
                assert len(chosen) == 1

    check()


@pytest.mark.parametrize("n", [1, 2, 3, 4, 5])
def test_paxos_acceptor_state_invariant_property(n: int) -> None:
    index_lists = st.lists(st.integers(0, n - 1), max_size=n + 1)
    op = st.tuples(
        st.sampled_from(["prepare", "accept"]),
        st.integers(0, 6),
        st.text(alphabet="AB", min_size=1, max_size=2),
        index_lists,
    )

    @given(ops=st.lists(op, max_size=20))
    @settings(max_examples=100, deadline=None)
    def check(
        ops: list[tuple[str, int, str, list[int]]],
    ) -> None:
        cluster = PaxosCluster(n)
        quorum = n // 2 + 1
        promised = [0] * n
        accepted_num = [0] * n
        accepted_val: list[str | None] = [None] * n
        for kind, proposal_num, val, indices in ops:
            before_promised = list(promised)
            if kind == "prepare":
                before_acc = list(accepted_num)
                before_vals = list(accepted_val)
                promises = 0
                max_num = 0
                max_val: str | None = None
                for idx in indices:
                    if proposal_num > promised[idx]:
                        promised[idx] = proposal_num
                        promises += 1
                        if before_acc[idx] > max_num:
                            max_num = before_acc[idx]
                            max_val = before_vals[idx]
                res = cluster.prepare(proposal_num, indices)
                assert res.ok == (promises >= quorum)
                assert res.max_num == max_num
                assert res.max_val == max_val
            else:
                count = 0
                for idx in indices:
                    if proposal_num >= promised[idx]:
                        promised[idx] = proposal_num
                        accepted_num[idx] = proposal_num
                        accepted_val[idx] = val
                        count += 1
                assert cluster.accept(proposal_num, val, indices) == (count >= quorum)
            for idx in range(n):
                assert cluster.acceptors[idx].promised_num == promised[idx]
                assert cluster.acceptors[idx].accepted_num == accepted_num[idx]
                assert cluster.acceptors[idx].accepted_val == accepted_val[idx]
                assert promised[idx] >= before_promised[idx]
                assert accepted_num[idx] <= promised[idx]

    check()


@given(
    q1=st.sets(st.integers(0, 10), max_size=6),
    q2=st.sets(st.integers(0, 10), max_size=6),
)
@settings(max_examples=100, deadline=None)
def test_flexible_quorum_property(q1: set[int], q2: set[int]) -> None:
    assert validate_flexible_quorums(q1, q2) == bool(q1 & q2)
