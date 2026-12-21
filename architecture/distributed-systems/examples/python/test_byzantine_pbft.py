"""Tests for Module 13 algorithm marker: PBFT_COMMIT_CHECK."""

from __future__ import annotations

from hypothesis import given, settings
from hypothesis import strategies as st

from lib.byzantine_pbft import PbftNode, can_tolerate_byzantine


def test_byzantine_3f_plus_1_bound() -> None:
    assert can_tolerate_byzantine(3, 1) is False
    assert can_tolerate_byzantine(4, 1) is True
    assert can_tolerate_byzantine(5, 2) is False
    assert can_tolerate_byzantine(7, 2) is True
    assert can_tolerate_byzantine(1, 0) is True
    assert can_tolerate_byzantine(0, 0) is False


def test_pbft_prepare_and_commit_thresholds() -> None:
    node = PbftNode(1, 4)
    assert node.f == 1
    digest = "sha256_hash_of_transaction_payload"
    assert node.handle_pre_prepare(0, 1, digest) is True

    # Mismatched digest neither votes nor sets prepared.
    assert node.handle_prepare(0, "wrong", digest) is False
    assert node.prepared is False
    # Threshold 2f = 2 distinct preparers.
    assert node.handle_prepare(1, digest, digest) is False
    assert node.handle_prepare(1, digest, digest) is False  # duplicate ignored
    assert node.prepared is False
    assert node.handle_prepare(2, digest, digest) is True
    assert node.prepared is True

    # Threshold 2f + 1 = 3 distinct commits.
    assert node.handle_commit(0, digest, digest) is False
    assert node.handle_commit(1, digest, digest) is False
    assert node.handle_commit(1, digest, digest) is False  # duplicate ignored
    assert node.committed is False
    assert node.handle_commit(2, digest, digest) is True
    assert node.committed is True

    # Once committed/prepared, mismatch still returns false without losing state.
    assert node.handle_prepare(3, "wrong", digest) is False
    assert node.prepared is True
    assert node.handle_commit(3, "wrong", digest) is False
    assert node.committed is True


def test_pbft_edges_and_zero_tolerance_cluster() -> None:
    node = PbftNode(0, 1)  # f = 0, prepare threshold 0, commit threshold 1
    assert node.f == 0
    assert node.handle_prepare(1, "D", "D") is True
    assert node.prepared is True
    assert node.committed is False
    assert node.handle_commit(1, "D", "D") is True
    assert node.committed is True

    n2 = PbftNode(0, 7)
    assert n2.f == 2
    # Needs 2f = 4 distinct prepares.
    assert n2.handle_prepare(0, "D", "D") is False
    assert n2.handle_prepare(1, "D", "D") is False
    assert n2.handle_prepare(2, "D", "D") is False
    assert n2.handle_prepare(3, "D", "D") is True
    # Needs 2f + 1 = 5 distinct commits.
    for i in range(4):
        assert n2.handle_commit(i, "D", "D") is False
    assert n2.handle_commit(4, "D", "D") is True

    # Pre-prepare validation guards.
    assert node.handle_pre_prepare(0, 0, "D") is True
    assert node.handle_pre_prepare(-1, 0, "D") is False
    assert node.handle_pre_prepare(0, -1, "D") is False
    assert node.handle_pre_prepare(0, 0, "") is False

    # Commits can make a node committed without prepare votes (class invariant).
    fresh = PbftNode(0, 4)
    assert fresh.handle_commit(0, "D", "D") is False
    assert fresh.handle_commit(1, "D", "D") is False
    assert fresh.handle_commit(2, "D", "D") is True
    assert fresh.prepared is False
    assert fresh.committed is True


@given(N=st.integers(0, 120), f=st.integers(0, 60))
@settings(max_examples=100, deadline=None)
def test_byzantine_bound_property(N: int, f: int) -> None:
    assert can_tolerate_byzantine(N, f) == (N - 2 * f > f)
    assert can_tolerate_byzantine(N, f) == (N >= 3 * f + 1)


@given(
    total_nodes=st.integers(1, 15),
    events=st.lists(
        st.tuples(st.booleans(), st.integers(0, 20), st.booleans()),
        max_size=30,
    ),
)
@settings(max_examples=120, deadline=None)
def test_pbft_voting_property(
    total_nodes: int,
    events: list[tuple[bool, int, bool]],
) -> None:
    node = PbftNode(0, total_nodes)
    f = (total_nodes - 1) // 3
    assert node.f == f
    prepare_votes: set[int] = set()
    commit_votes: set[int] = set()
    prepared = False
    committed = False
    expected_digest = "D"
    for is_prepare, from_node, matches in events:
        digest = expected_digest if matches else "X"
        if is_prepare:
            if matches:
                prepare_votes.add(from_node)
                if len(prepare_votes) >= 2 * f:
                    prepared = True
                expected = prepared
            else:
                expected = False
            got = node.handle_prepare(from_node, digest, expected_digest)
        else:
            if matches:
                commit_votes.add(from_node)
                if len(commit_votes) >= 2 * f + 1:
                    committed = True
                expected = committed
            else:
                expected = False
            got = node.handle_commit(from_node, digest, expected_digest)
        assert got == expected
        assert node.prepared == prepared
        assert node.committed == committed
