"""Tests for ARIESRecoveryEngine (ARIES_RECOVER)."""

from hypothesis import given, settings
from hypothesis import strategies as st

from lib.aries_wal_recovery import ARIESRecoveryEngine, DiskPage


def test_analysis_redo_undo_with_clr_logging() -> None:
    aries = ARIESRecoveryEngine()
    l1 = aries.append_log(1, "BEGIN", 0)
    l2 = aries.append_log(1, "UPDATE", l1.lsn, page_id=10, before_val=0, after_val=100)
    aries.disk_pages[10] = DiskPage(value=100, page_lsn=l2.lsn)
    aries.append_log(1, "COMMIT", l2.lsn)

    l4 = aries.append_log(2, "BEGIN", 0)
    l5 = aries.append_log(2, "UPDATE", l4.lsn, page_id=20, before_val=0, after_val=999)
    aries.disk_pages[20] = DiskPage(value=999, page_lsn=l5.lsn)

    result = aries.recover()
    assert result.loser_txns == {2}
    assert l5.lsn in result.undone_lsns
    assert result.redone_lsns == []
    assert aries.disk_pages[20].value == 0
    assert aries.disk_pages[10].value == 100
    last_record = aries.log[-1]
    assert last_record.type == "CLR"
    assert last_record.after_val == 0
    assert last_record.undo_next_lsn == l4.lsn


def test_crash_during_recovery_is_idempotent_via_clrs() -> None:
    aries = ARIESRecoveryEngine()
    l1 = aries.append_log(1, "BEGIN", 0)
    l2 = aries.append_log(1, "UPDATE", l1.lsn, page_id=10, before_val=0, after_val=50)
    aries.disk_pages[10] = DiskPage(value=50, page_lsn=l2.lsn)
    clr = aries.append_log(
        1,
        "CLR",
        l2.lsn,
        page_id=10,
        before_val=50,
        after_val=0,
        undo_next_lsn=l1.lsn,
    )
    aries.disk_pages[10] = DiskPage(value=0, page_lsn=clr.lsn)

    second = aries.recover()
    assert aries.disk_pages[10].value == 0
    assert second.loser_txns == {1}
    assert second.undone_lsns == []


def test_rolls_back_a_transaction_that_was_open_at_the_checkpoint() -> None:
    aries = ARIESRecoveryEngine()
    begin = aries.append_log(2, "BEGIN", 0)
    update = aries.append_log(2, "UPDATE", begin.lsn, page_id=20, before_val=0, after_val=999)
    aries.checkpoint()

    result = aries.recover()
    assert result.loser_txns == {2}
    assert result.undone_lsns == [update.lsn]
    assert aries.disk_pages[20].value == 0


def test_empty_log_checkpoint_and_redo_repeats_history() -> None:
    aries = ARIESRecoveryEngine()
    empty = aries.recover()
    assert empty.loser_txns == set()
    assert empty.redone_lsns == []
    assert empty.undone_lsns == []

    fresh = ARIESRecoveryEngine()
    fresh.checkpoint()
    assert fresh.recover().loser_txns == set()

    aries.append_log(1, "BEGIN", 0)
    upd = aries.append_log(1, "UPDATE", 1, page_id=7, before_val=5, after_val=8)
    aries.append_log(1, "COMMIT", upd.lsn)
    aries.checkpoint()
    assert aries.checkpoint_lsn == 3

    first = aries.recover()
    assert first.loser_txns == set()
    assert first.redone_lsns == [upd.lsn]
    assert aries.disk_pages[7].value == 8
    assert first.undone_lsns == []

    second = aries.recover()
    assert second.redone_lsns == []
    assert aries.disk_pages[7].value == 8


@settings(max_examples=70)
@given(
    transactions=st.lists(
        st.tuples(
            st.lists(st.integers(min_value=1, max_value=20), min_size=0, max_size=4),
            st.booleans(),
        ),
        min_size=0,
        max_size=4,
    ),
    flush_mask=st.lists(st.booleans(), min_size=0, max_size=40),
)
def test_property_recovery_matches_committed_transaction_oracle(
    transactions: list[tuple[list[int], bool]],
    flush_mask: list[bool],
) -> None:
    aries = ARIESRecoveryEngine()
    logical: dict[int, int] = {}
    committed_oracle: dict[int, int] = {}
    flush_index = 0
    expected_losers: set[int] = set()
    loser_update_count = 0

    for txn_index, (values, should_commit) in enumerate(transactions, start=1):
        page_id = txn_index - 1
        prev = aries.append_log(txn_index, "BEGIN", 0).lsn
        pending_committed = dict(committed_oracle)
        for value in values:
            before = logical.get(page_id, 0)
            rec = aries.append_log(
                txn_index,
                "UPDATE",
                prev,
                page_id=page_id,
                before_val=before,
                after_val=value,
            )
            prev = rec.lsn
            logical[page_id] = value
            pending_committed[page_id] = value
            if should_commit:
                flush_flag = flush_mask[flush_index % len(flush_mask)] if flush_mask else True
                flush_index += 1
                if flush_flag:
                    aries.disk_pages[page_id] = DiskPage(value=value, page_lsn=rec.lsn)
            else:
                loser_update_count += 1

        if should_commit:
            aries.append_log(txn_index, "COMMIT", prev)
            committed_oracle = pending_committed
        else:
            expected_losers.add(txn_index)
            if values:
                logical[page_id] = committed_oracle.get(page_id, 0)

    result = aries.recover()
    assert result.loser_txns == expected_losers
    assert len(result.undone_lsns) == loser_update_count
    for page_id, expected_value in committed_oracle.items():
        assert aries.disk_pages[page_id].value == expected_value
    for page_id in range(len(transactions)):
        if page_id not in committed_oracle:
            assert aries.disk_pages.get(page_id) is None or aries.disk_pages[page_id].value == 0
