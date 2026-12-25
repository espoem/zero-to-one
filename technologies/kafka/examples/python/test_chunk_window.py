import pytest
from hypothesis import given
from hypothesis import strategies as st

from lib.chunk_window import Change, ChunkWindow, RowEvent, TableLogEntry, Watermark

LOW, HIGH = Watermark(high=False), Watermark(high=True)


def _apply(copy: dict[str, str], key: str, row: str | None) -> None:
    if row is None:
        copy.pop(key, None)
    else:
        copy[key] = row


def test_a_row_that_changes_while_its_chunk_is_read_is_sent_only_with_its_new_value() -> None:
    window = ChunkWindow()
    window.read(LOW)
    window.load({"o-1": "open", "o-2": "open", "o-3": "open"})
    assert window.read(Change("o-1", "paid")) == [RowEvent("o-1", "paid", from_snapshot=False)]
    assert window.read(Change("o-3", None)) == [RowEvent("o-3", None, from_snapshot=False)]
    assert window.read(HIGH) == [RowEvent("o-2", "open", from_snapshot=True)]


def test_a_high_watermark_needs_a_chunk() -> None:
    with pytest.raises(ValueError, match="without a chunk"):
        ChunkWindow().read(HIGH)


_changes = st.lists(
    st.builds(Change, st.sampled_from("abc"), st.none() | st.text(max_size=3)), max_size=8
)


@given(
    st.dictionaries(st.sampled_from("abc"), st.text(max_size=3)),
    _changes,
    _changes,
    _changes,
    _changes,
)
def test_the_copy_equals_the_table_at_every_position_after_the_snapshot(
    start: dict[str, str],
    before: list[Change],
    before_select: list[Change],
    after_select: list[Change],
    later: list[Change],
) -> None:
    chunk = dict(start)
    for change in [*before, *before_select]:
        _apply(chunk, change.key, change.row)
    log: list[TableLogEntry] = [*before, LOW, *before_select, *after_select, HIGH, *later]

    window = ChunkWindow()
    window.load(chunk)
    table, copy = dict(start), dict[str, str]()
    complete = False
    for entry in log:
        for delivery in window.read(entry):
            _apply(copy, delivery.key, delivery.row)
        if isinstance(entry, Change):
            _apply(table, entry.key, entry.row)
        complete = complete or entry == HIGH
        assert copy == table if complete else copy.items() <= table.items()
