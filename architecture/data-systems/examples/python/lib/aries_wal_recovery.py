"""ARIES write-ahead-log crash recovery engine (architecture/data-systems Module 06)."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

LogType = Literal["BEGIN", "UPDATE", "COMMIT", "CLR"]


@dataclass
class LogRecord:
    lsn: int
    prev_lsn: int
    txn_id: int
    type: LogType
    page_id: int | None = None
    before_val: int | None = None
    after_val: int | None = None
    undo_next_lsn: int | None = None


@dataclass
class DiskPage:
    value: int
    page_lsn: int


@dataclass
class RecoveryResult:
    loser_txns: set[int]
    redone_lsns: list[int]
    undone_lsns: list[int]


class ARIESRecoveryEngine:
    """Analysis, repeating-history Redo, and CLR-logged Undo."""

    def __init__(self) -> None:
        self.log: list[LogRecord] = []
        self.current_lsn = 1
        self.checkpoint_lsn: int | None = None
        # The open transactions at the checkpoint, each with its last LSN.
        self.checkpoint_txns: dict[int, int] = {}
        self.disk_pages: dict[int, DiskPage] = {}

    def append_log(
        self,
        txn_id: int,
        record_type: LogType,
        prev_lsn: int,
        *,
        page_id: int | None = None,
        before_val: int | None = None,
        after_val: int | None = None,
        undo_next_lsn: int | None = None,
    ) -> LogRecord:
        lsn = self.current_lsn
        self.current_lsn += 1
        record = LogRecord(
            lsn=lsn,
            prev_lsn=prev_lsn,
            txn_id=txn_id,
            type=record_type,
            page_id=page_id,
            before_val=before_val,
            after_val=after_val,
            undo_next_lsn=undo_next_lsn,
        )
        self.log.append(record)
        return record

    def checkpoint(self) -> None:
        self.checkpoint_txns = {}
        for rec in self.log:
            if rec.type == "COMMIT":
                self.checkpoint_txns.pop(rec.txn_id, None)
            else:
                self.checkpoint_txns[rec.txn_id] = rec.lsn
        self.checkpoint_lsn = self.current_lsn - 1

    def recover(self) -> RecoveryResult:
        start_lsn = (
            self.checkpoint_lsn
            if self.checkpoint_lsn is not None and self.checkpoint_lsn > 0
            else 1
        )

        active_txns: set[int] = set(self.checkpoint_txns)
        dirty_page_table: dict[int, int] = {}
        txn_last_lsn: dict[int, int] = dict(self.checkpoint_txns)

        for index in range(start_lsn - 1, len(self.log)):
            rec = self.log[index]
            txn_last_lsn[rec.txn_id] = rec.lsn
            if rec.type == "BEGIN":
                active_txns.add(rec.txn_id)
            elif rec.type == "COMMIT":
                active_txns.discard(rec.txn_id)
            elif rec.type == "UPDATE" and rec.page_id is not None:
                if rec.page_id not in dirty_page_table:
                    dirty_page_table[rec.page_id] = rec.lsn

        loser_txns = set(active_txns)
        min_rec_lsn = self.log[0].lsn if self.log else 1
        for rec_lsn in dirty_page_table.values():
            if rec_lsn < min_rec_lsn:
                min_rec_lsn = rec_lsn

        redone_lsns: list[int] = []
        for index in range(min_rec_lsn - 1, len(self.log)):
            rec = self.log[index]
            if rec.type in ("UPDATE", "CLR"):
                assert rec.page_id is not None
                page = self.disk_pages.get(rec.page_id, DiskPage(value=0, page_lsn=0))
                if page.page_lsn < rec.lsn:
                    assert rec.after_val is not None
                    page.value = rec.after_val
                    page.page_lsn = rec.lsn
                    self.disk_pages[rec.page_id] = page
                    redone_lsns.append(rec.lsn)

        undone_lsns: list[int] = []
        undocandidates: list[int] = []
        for loser in loser_txns:
            last_lsn = txn_last_lsn.get(loser)
            if last_lsn:
                undocandidates.append(last_lsn)

        while undocandidates:
            undocandidates.sort(reverse=True)
            lsn_to_undo = undocandidates.pop(0)
            rec = self.log[lsn_to_undo - 1]

            if rec.type == "UPDATE":
                assert rec.page_id is not None
                clr = self.append_log(
                    rec.txn_id,
                    "CLR",
                    lsn_to_undo,
                    page_id=rec.page_id,
                    before_val=rec.after_val,
                    after_val=rec.before_val,
                    undo_next_lsn=rec.prev_lsn,
                )
                page = self.disk_pages[rec.page_id]
                assert rec.before_val is not None
                page.value = rec.before_val
                page.page_lsn = clr.lsn
                undone_lsns.append(rec.lsn)
                if rec.prev_lsn > 0:
                    undocandidates.append(rec.prev_lsn)
            elif rec.type == "CLR" and rec.undo_next_lsn is not None and rec.undo_next_lsn > 0:
                undocandidates.append(rec.undo_next_lsn)
            elif rec.prev_lsn > 0:
                undocandidates.append(rec.prev_lsn)

        return RecoveryResult(
            loser_txns=loser_txns,
            redone_lsns=redone_lsns,
            undone_lsns=undone_lsns,
        )
