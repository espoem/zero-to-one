"""Tests for MVCCTransactionManager (MVCC_IS_VISIBLE)."""

import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

from lib.mvcc_transaction_manager import MVCCTransactionManager, Snapshot, VersionedRow


def test_snapshot_isolation_prevents_non_repeatable_reads() -> None:
    mvcc: MVCCTransactionManager[dict[str, int]] = MVCCTransactionManager()
    t0 = mvcc.begin_transaction()
    mvcc.insert(t0, "acc1", {"balance": 100})
    mvcc.commit(t0.txn_id)

    t1 = mvcc.begin_transaction()
    row = mvcc.get(t1, "acc1")
    assert row is not None and row.data["balance"] == 100

    t2 = mvcc.begin_transaction()
    mvcc.update(t2, "acc1", {"balance": 250})
    mvcc.commit(t2.txn_id)

    row = mvcc.get(t1, "acc1")
    assert row is not None and row.data["balance"] == 100
    assert mvcc.get(t1, "acc1") is not None
    mvcc.commit(t1.txn_id)

    t3 = mvcc.begin_transaction()
    row = mvcc.get(t3, "acc1")
    assert row is not None and row.data["balance"] == 250
    mvcc.commit(t3.txn_id)


def test_write_skew_under_snapshot_isolation_and_ssi_abort() -> None:
    mvcc: MVCCTransactionManager[dict[str, object]] = MVCCTransactionManager()
    t0 = mvcc.begin_transaction()
    mvcc.insert(t0, "alice", {"name": "Alice", "onCall": True})
    mvcc.insert(t0, "bob", {"name": "Bob", "onCall": True})
    mvcc.commit(t0.txn_id)

    t1 = mvcc.begin_transaction()
    t2 = mvcc.begin_transaction()
    on_call_1 = mvcc.scan(t1, lambda doctor: bool(doctor["onCall"]))
    on_call_2 = mvcc.scan(t2, lambda doctor: bool(doctor["onCall"]))
    assert len(on_call_1) == 2
    assert len(on_call_2) == 2

    mvcc.update(t1, "alice", {"name": "Alice", "onCall": False})
    mvcc.commit(t1.txn_id)
    mvcc.update(t2, "bob", {"name": "Bob", "onCall": False})
    mvcc.commit(t2.txn_id)

    audit = mvcc.begin_transaction()
    assert mvcc.scan(audit, lambda doctor: bool(doctor["onCall"])) == []
    mvcc.commit(audit.txn_id)

    ssi: MVCCTransactionManager[int] = MVCCTransactionManager()
    s1 = ssi.begin_transaction()
    s2 = ssi.begin_transaction()
    ssi.record_rw_edge(s1.txn_id, s2.txn_id)
    ssi.record_rw_edge(s1.txn_id, s1.txn_id)
    try:
        ssi.record_rw_edge(s2.txn_id, s1.txn_id)
    except RuntimeError as exc:
        assert "SSI Serialization Failure" in str(exc)
        assert "Dangerous Structure Detected" in str(exc)
    else:
        raise AssertionError("expected SSI dangerous structure error")
    assert s1.txn_id in ssi.out_rw_edges[s2.txn_id]


def test_transaction_lifecycle_conflicts_and_abort() -> None:
    mvcc: MVCCTransactionManager[str] = MVCCTransactionManager()
    t1 = mvcc.begin_transaction()
    mvcc.insert(t1, "row", "own")
    assert mvcc.get(t1, "row") is not None

    t2 = mvcc.begin_transaction()
    assert mvcc.get(t2, "row") is None
    try:
        mvcc.update(t2, "row", "bug")
    except ValueError as exc:
        assert "not found or not visible" in str(exc)
    else:
        raise AssertionError("expected missing row error")

    mvcc.commit(t1.txn_id)
    assert mvcc.get(t2, "row") is None

    t3 = mvcc.begin_transaction()
    row = mvcc.get(t3, "row")
    assert row is not None
    mvcc.update(t3, "row", "t3")
    t4 = mvcc.begin_transaction()
    try:
        mvcc.update(t4, "row", "t4")
    except ValueError as exc:
        assert "Write-write conflict" in str(exc)
    else:
        raise AssertionError("expected write-write conflict")
    mvcc.abort(t3.txn_id)

    try:
        mvcc.commit(t3.txn_id)
    except ValueError as exc:
        assert "not active" in str(exc)
    else:
        raise AssertionError("expected inactive commit error")
    try:
        mvcc.abort(t3.txn_id)
    except ValueError as exc:
        assert "not active" in str(exc)
    else:
        raise AssertionError("expected inactive abort error")

    assert mvcc.get(t2, "row") is None
    assert mvcc.scan(t2) == []
    t5 = mvcc.begin_transaction()
    row = mvcc.get(t5, "row")
    assert row is not None and row.data == "own"
    assert mvcc.scan(t5) == ["own"]
    mvcc.commit(t5.txn_id)
    mvcc.commit(t2.txn_id)
    mvcc.commit(t4.txn_id)


@settings(max_examples=80)
@given(
    steps=st.lists(
        st.tuples(
            st.integers(min_value=0, max_value=20),
            st.booleans(),
        ),
        min_size=0,
        max_size=40,
    )
)
def test_property_committed_versions_invisible_to_older_snapshots(
    steps: list[tuple[int, bool]],
) -> None:
    mvcc: MVCCTransactionManager[int] = MVCCTransactionManager()
    seed = mvcc.begin_transaction()
    mvcc.insert(seed, "row", 0)
    mvcc.commit(seed.txn_id)

    snapshots: list[tuple[Snapshot, int]] = []
    expected_latest = 0
    for value, take_snapshot in steps:
        if take_snapshot:
            snapshots.append((mvcc.begin_transaction(), expected_latest))
        writer = mvcc.begin_transaction()
        mvcc.update(writer, "row", value)
        mvcc.commit(writer.txn_id)
        expected_latest = value

        for snapshot, expected in snapshots:
            row = mvcc.get(snapshot, "row")
            assert row is not None
            assert row.data == expected
            assert isinstance(row, VersionedRow)

    writer = mvcc.begin_transaction()
    row = mvcc.get(writer, "row")
    assert row is not None and row.data == expected_latest
    mvcc.commit(writer.txn_id)
    for snapshot, _ in snapshots:
        mvcc.commit(snapshot.txn_id)


def test_refuses_a_pivot_whose_outgoing_rw_edge_appears_last() -> None:
    ssi = MVCCTransactionManager[int]()
    first, second, third = (ssi.begin_transaction().txn_id for _ in range(3))

    ssi.record_rw_edge(first, second)
    with pytest.raises(RuntimeError, match=f"Txn {second} is a pivot"):
        ssi.record_rw_edge(second, third)
