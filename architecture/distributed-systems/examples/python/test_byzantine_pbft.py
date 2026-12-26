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
    assert node.handle_pre_prepare(0, 1, "D") is True

    # Threshold 2f = 2 distinct backups.
    assert node.handle_prepare(1, "D") is False
    assert node.handle_prepare(1, "D") is False  # duplicate ignored
    assert node.handle_prepare(3, "wrong") is False
    assert node.handle_prepare(2, "D") is True

    # Threshold 2f + 1 = 3 distinct commits.
    assert node.handle_commit(0, "D") is False
    assert node.handle_commit(1, "D") is False
    assert node.handle_commit(1, "D") is False  # duplicate ignored
    assert node.handle_commit(3, "wrong") is False
    assert node.handle_commit(2, "D") is True


def test_pbft_primary_prepare_does_not_count() -> None:
    node = PbftNode(1, 4)
    assert node.handle_pre_prepare(0, 1, "D") is True
    assert node.handle_prepare(0, "D") is False
    assert node.handle_prepare(1, "D") is False
    assert node.handle_prepare(3, "D") is True


def test_pbft_refuses_a_second_digest_and_commits_only_when_prepared() -> None:
    node = PbftNode(1, 4)
    for sender in (0, 2, 3):
        assert node.handle_commit(sender, "D") is False  # no pre-prepare yet
    assert node.handle_pre_prepare(0, 1, "D") is True
    assert node.handle_pre_prepare(0, 1, "other") is False
    assert node.committed is False
    assert node.handle_prepare(2, "D") is False
    assert node.handle_prepare(3, "D") is True
    assert node.committed is True  # the earlier commits count now


def test_pbft_edges_and_zero_tolerance_cluster() -> None:
    single = PbftNode(0, 1)  # f = 0, no prepares needed, one commit needed
    assert single.handle_pre_prepare(-1, 0, "D") is False
    assert single.handle_pre_prepare(0, -1, "D") is False
    assert single.handle_pre_prepare(0, 0, "") is False
    assert single.prepared is False
    assert single.handle_pre_prepare(0, 0, "D") is True
    assert single.prepared is True
    assert single.committed is False
    assert single.handle_commit(0, "D") is True


@given(N=st.integers(0, 120), f=st.integers(0, 60))
@settings(max_examples=100, deadline=None)
def test_byzantine_bound_property(N: int, f: int) -> None:
    assert can_tolerate_byzantine(N, f) == (N - 2 * f > f)
    assert can_tolerate_byzantine(N, f) == (N >= 3 * f + 1)


@given(
    total_nodes=st.integers(1, 10),
    view=st.integers(0, 12),
    events=st.lists(
        st.tuples(
            st.sampled_from(["pre-prepare", "prepare", "commit"]),
            st.integers(0, 9),
            st.sampled_from(["D", "X"]),
        ),
        max_size=30,
    ),
)
@settings(max_examples=150, deadline=None)
def test_pbft_voting_property(
    total_nodes: int, view: int, events: list[tuple[str, int, str]]
) -> None:
    node = PbftNode(0, total_nodes)
    f = (total_nodes - 1) // 3
    history: list[tuple[str, int, str]] = []
    for kind, sender_seed, digest in events:
        sender = sender_seed % total_nodes
        history.append((kind, sender, digest))
        if kind == "pre-prepare":
            node.handle_pre_prepare(view, 0, digest)
        elif kind == "prepare":
            node.handle_prepare(sender, digest)
        else:
            node.handle_commit(sender, digest)

        # The oracle recomputes the certificates from the whole history.
        accepted = next((d for k, _, d in history if k == "pre-prepare"), None)

        def supporters(phase: str) -> set[int]:
            return {
                n
                for n in range(total_nodes)
                if accepted is not None
                and next((d for k, s, d in history if k == phase and s == n), None) == accepted
            }

        backups = supporters("prepare") - {view % total_nodes}
        prepared = accepted is not None and len(backups) >= 2 * f
        assert node.prepared == prepared
        assert node.committed == (prepared and len(supporters("commit")) >= 2 * f + 1)
