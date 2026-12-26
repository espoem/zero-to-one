"""MVCC transaction manager with snapshot isolation and SSI edge tracking (Module 05)."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Generic, TypeVar

T = TypeVar("T")


@dataclass
class VersionedRow(Generic[T]):
    id: str
    data: T
    xmin: int
    xmax: int | None = None


@dataclass
class Snapshot:
    txn_id: int
    active_txn_ids: set[int] = field(default_factory=set)


class MVCCTransactionManager(Generic[T]):
    """Versioned rows with snapshot visibility and rw-antidependency detection."""

    def __init__(self) -> None:
        self._current_txn_id = 1
        self.committed_txns: set[int] = set()
        self.active_txns: set[int] = set()
        self.table: list[VersionedRow[T]] = []
        self.in_rw_edges: dict[int, set[int]] = {}
        self.out_rw_edges: dict[int, set[int]] = {}

    def begin_transaction(self) -> Snapshot:
        txn_id = self._current_txn_id
        self._current_txn_id += 1
        snapshot = Snapshot(txn_id=txn_id, active_txn_ids=set(self.active_txns))
        self.active_txns.add(txn_id)
        self.in_rw_edges[txn_id] = set()
        self.out_rw_edges[txn_id] = set()
        return snapshot

    def commit(self, txn_id: int) -> None:
        if txn_id not in self.active_txns:
            raise ValueError("Transaction not active")
        self.active_txns.remove(txn_id)
        self.committed_txns.add(txn_id)

    def abort(self, txn_id: int) -> None:
        if txn_id not in self.active_txns:
            raise ValueError("Transaction not active")
        self.active_txns.remove(txn_id)

    def insert(self, snapshot: Snapshot, row_id: str, data: T) -> None:
        self.table.append(VersionedRow(id=row_id, data=data, xmin=snapshot.txn_id, xmax=None))

    def update(self, snapshot: Snapshot, row_id: str, new_data: T) -> None:
        visible = self.get(snapshot, row_id)
        if visible is None:
            raise ValueError(f"Row {row_id} not found or not visible")

        if visible.xmax is not None and (
            visible.xmax in self.active_txns or visible.xmax in self.committed_txns
        ):
            raise ValueError(
                f"Write-write conflict on row {row_id}: already modified by txn {visible.xmax}"
            )

        visible.xmax = snapshot.txn_id
        self.table.append(VersionedRow(id=row_id, data=new_data, xmin=snapshot.txn_id, xmax=None))

    def get(self, snapshot: Snapshot, row_id: str) -> VersionedRow[T] | None:
        for row in reversed(self.table):
            if row.id == row_id and self.is_visible(row, snapshot):
                return row
        return None

    def scan(self, snapshot: Snapshot, predicate: Callable[[T], bool] | None = None) -> list[T]:
        results: list[T] = []
        seen_ids: set[str] = set()

        for row in reversed(self.table):
            if row.id not in seen_ids:
                if self.is_visible(row, snapshot):
                    seen_ids.add(row.id)
                    if predicate is None or predicate(row.data):
                        results.append(row.data)
        return results

    def is_visible(self, row: VersionedRow[T], snapshot: Snapshot) -> bool:
        txn_id = snapshot.txn_id
        active_txn_ids = snapshot.active_txn_ids

        if row.xmin == txn_id:
            return row.xmax is None or row.xmax != txn_id
        if row.xmin > txn_id:
            return False

        created_committed = row.xmin in self.committed_txns and row.xmin not in active_txn_ids
        if not created_committed:
            return False
        if row.xmax is None:
            return True
        if row.xmax == txn_id:
            return False
        if row.xmax > txn_id:
            return True
        if row.xmax in active_txn_ids:
            return True
        return row.xmax not in self.committed_txns

    def record_rw_edge(self, reader_txn_id: int, writer_txn_id: int) -> None:
        if reader_txn_id == writer_txn_id:
            return

        out_edges = self.out_rw_edges.get(reader_txn_id)
        if out_edges is not None:
            out_edges.add(writer_txn_id)
        in_edges = self.in_rw_edges.get(writer_txn_id)
        if in_edges is not None:
            in_edges.add(reader_txn_id)

        # The new edge can make either end the pivot.
        for txn_id in (writer_txn_id, reader_txn_id):
            if self.in_rw_edges.get(txn_id) and self.out_rw_edges.get(txn_id):
                raise RuntimeError(
                    "SSI Serialization Failure (Dangerous Structure Detected): "
                    f"Txn {txn_id} is a pivot between rw-dependencies! "
                    "Aborting to prevent Write Skew."
                )
