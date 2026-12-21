"""Tests for Module 05 algorithm marker: ABD_READ_WITH_REPAIR."""

from __future__ import annotations

import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

from lib.replication_quorums import AbdRegister, ChainReplication, ReplicaCell


def test_abd_naive_new_then_old_anomaly() -> None:
    reg = AbdRegister(3)
    reg.replicas[0] = ReplicaCell(version=1, val=1)
    assert reg.read_naive([0, 1]) == 1
    assert reg.read_naive([1, 2]) == 0


def test_abd_read_with_repair_restores_linearizability() -> None:
    reg = AbdRegister(3)
    reg.replicas[0] = ReplicaCell(version=1, val=1)
    assert reg.read_with_repair([0, 1], [1, 2]) == 1
    assert reg.replicas[1] == ReplicaCell(version=1, val=1)
    assert reg.replicas[2] == ReplicaCell(version=1, val=1)
    assert reg.read_with_repair([1, 2], [1, 2]) == 1
    assert reg.read_naive([1, 2]) == 1


def test_abd_write_versions_and_quorums() -> None:
    reg = AbdRegister(3)
    assert (reg.N, reg.R, reg.W) == (3, 2, 2)
    assert reg.write(7, [0, 1]) == 1
    assert reg.replicas[0] == ReplicaCell(1, 7)
    assert reg.replicas[1] == ReplicaCell(1, 7)
    assert reg.replicas[2] == ReplicaCell(0, 0)
    assert reg.write(9, [1, 2]) == 2
    assert reg.replicas[0] == ReplicaCell(1, 7)
    assert reg.replicas[1] == ReplicaCell(2, 9)
    assert reg.replicas[2] == ReplicaCell(2, 9)
    assert reg.read_with_repair([0, 2], [0]) == 9
    assert reg.replicas[0] == ReplicaCell(2, 9)


def test_abd_edges_and_chain_replication() -> None:
    reg = AbdRegister(1)
    assert (reg.N, reg.R, reg.W) == (1, 1, 1)
    assert reg.read_with_repair([0], [0]) == 0  # max version 0 > -1
    assert reg.write(42, []) == 1  # empty quorum still returns next version
    assert reg.read_with_repair([], [0]) == 0
    assert reg.replicas[0].version == 0  # nothing repaired below maxVer=-1

    chain = ChainReplication(3)
    assert chain.read_tail() == 0
    assert chain.write(42) is True
    assert chain.read_tail() == 42


@pytest.mark.parametrize("n", [1, 3, 5])
def test_abd_property_completed_majority_writes_are_always_visible(n: int) -> None:
    r = n // 2 + 1
    quorum = st.sets(st.integers(0, n - 1), min_size=r, max_size=r)

    @given(
        write_quorums=st.lists(quorum, min_size=1, max_size=6),
        read_quorums=st.lists(quorum, min_size=1, max_size=6),
        repair_quorums=st.lists(quorum, min_size=1, max_size=6),
    )
    @settings(max_examples=50, deadline=None)
    def check(
        write_quorums: list[set[int]],
        read_quorums: list[set[int]],
        repair_quorums: list[set[int]],
    ) -> None:
        reg = AbdRegister(n)
        last_val = 0
        for i, wq in enumerate(write_quorums, start=1):
            val = i * 11
            prev_max = max(reg.replicas[idx].version for idx in wq)
            ver = reg.write(val, sorted(wq))
            assert ver == prev_max + 1
            for idx in wq:
                assert reg.replicas[idx] == ReplicaCell(ver, val)
            last_val = val
            rq = sorted(read_quorums[i % len(read_quorums)])
            repair = sorted(repair_quorums[i % len(repair_quorums)])
            assert reg.read_with_repair(rq, repair) == last_val
            # After repairing a majority, every majority naive read sees it.
            assert reg.read_naive(sorted(wq)) == last_val

    check()


@pytest.mark.parametrize("n", [1, 3, 5, 6])
def test_abd_read_repair_property_matches_oracle(n: int) -> None:
    cell = st.tuples(st.integers(-2, 8), st.integers(-5, 5))
    indices = st.sets(st.integers(0, n - 1), max_size=n)

    @given(
        cells=st.lists(cell, min_size=n, max_size=n),
        read_q=indices,
        repair_q=indices,
    )
    @settings(max_examples=100, deadline=None)
    def check(
        cells: list[tuple[int, int]],
        read_q: set[int],
        repair_q: set[int],
    ) -> None:
        reg = AbdRegister(n)
        for i, (version, val) in enumerate(cells):
            reg.replicas[i] = ReplicaCell(version, val)

        max_ver = -1
        max_val = 0
        for idx in sorted(read_q):
            if reg.replicas[idx].version > max_ver:
                max_ver = reg.replicas[idx].version
                max_val = reg.replicas[idx].val
        expected_repair = [ReplicaCell(r.version, r.val) for r in reg.replicas]
        for idx in sorted(repair_q):
            if expected_repair[idx].version < max_ver:
                expected_repair[idx].version = max_ver
                expected_repair[idx].val = max_val

        got = reg.read_with_repair(sorted(read_q), sorted(repair_q))
        assert got == max_val
        assert reg.replicas == expected_repair

        # Naive read returns the same observed value without mutating state.
        reg2 = AbdRegister(n)
        reg2.replicas = [ReplicaCell(version, val) for version, val in cells]
        assert reg2.read_naive(sorted(read_q)) == max_val
        assert reg2.replicas == [ReplicaCell(version, val) for version, val in cells]

    check()
