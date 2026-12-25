import pytest
from hypothesis import given
from hypothesis import strategies as st

from lib.table_copy import UNAVAILABLE, ChangeEvent, Row, TableCopy


def test_a_repeated_old_event_does_not_move_the_copy_back() -> None:
    copy = TableCopy()
    created = ChangeEvent("o-1", 10, {"state": "open"})
    assert copy.apply(created)
    assert copy.apply(ChangeEvent("o-1", 20, {"state": "paid"}))
    assert not copy.apply(created)
    assert copy.get("o-1") == {"state": "paid"}
    assert copy.apply(ChangeEvent("o-1", 30, None))
    assert not copy.apply(created)
    assert copy.get("o-1") is None


def test_an_unchanged_large_value_keeps_its_old_content() -> None:
    copy = TableCopy()
    copy.apply(ChangeEvent("o-1", 10, {"state": "open", "note": "long text"}))
    copy.apply(ChangeEvent("o-1", 20, {"state": "paid", "note": UNAVAILABLE}))
    assert copy.get("o-1") == {"state": "paid", "note": "long text"}
    with pytest.raises(ValueError, match="old value of note is not known"):
        copy.apply(ChangeEvent("o-2", 30, {"note": UNAVAILABLE}))


@given(st.data(), st.lists(st.tuples(st.sampled_from("abc"), st.none() | st.integers())))
def test_repeated_events_never_change_the_result(
    data: st.DataObject, changes: list[tuple[str, int | None]]
) -> None:
    events = [
        ChangeEvent(key, lsn, None if value is None else {"value": value})
        for lsn, (key, value) in enumerate(changes)
    ]
    expected: dict[str, Row | None] = {}
    copy = TableCopy()
    for index, event in enumerate(events):
        expected[event.key] = event.after
        copy.apply(event)
        restart = data.draw(st.integers(0, index))
        for repeated in events[restart : index + 1]:
            copy.apply(repeated)
            assert all(copy.get(key) == row for key, row in expected.items())
