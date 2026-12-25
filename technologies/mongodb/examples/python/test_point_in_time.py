"""Tests for a restore up to a chosen time."""

import pytest
from hypothesis import given
from hypothesis import strategies as st

from lib.point_in_time import Backup, Entry, restore


def test_a_restore_stops_just_before_the_mistake() -> None:
    log = [Entry(1, "a", 10), Entry(2, "b", 20), Entry(3, "a", None)]
    backup = Backup({"a": 10}, started=1, ended=1)
    assert restore(backup, log, 2) == {"a": 10, "b": 20}
    assert restore(backup, log, 3) == {"b": 20}


def test_a_backup_that_ended_after_the_mistake_cannot_go_back_before_it() -> None:
    with pytest.raises(ValueError, match="take an older one"):
        restore(Backup({}, started=3, ended=5), [], 4)


CHANGES = st.lists(st.tuples(st.sampled_from("abc"), st.none() | st.integers(0, 9)), max_size=12)
MOMENTS = st.lists(st.integers(0, 12), min_size=5, max_size=5).map(sorted)


@given(CHANGES, MOMENTS)
def test_a_copy_that_took_some_time_becomes_correct_with_the_oplog(
    changes: list[tuple[str, int | None]], moments: list[int]
) -> None:
    log = [Entry(time, *change) for time, change in enumerate(changes, start=1)]

    def state_at(time: int) -> dict[str, int]:
        return restore(Backup({}, 0, 0), log, time)

    started, *reads, until = moments
    # Each key is read at another moment, as in a real copy of a server in use.
    documents = {
        key: state_at(time)[key]
        for key, time in zip("abc", reads, strict=True)
        if key in state_at(time)
    }
    assert restore(Backup(documents, started, reads[-1]), log, until) == state_at(until)
