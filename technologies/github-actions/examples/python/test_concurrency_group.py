"""Tests for the runs of a concurrency group."""

import pytest
from hypothesis import given
from hypothesis import strategies as st

from lib.concurrency_group import ConcurrencyGroup


def test_the_default_cancels_only_the_older_waiting_run() -> None:
    group = ConcurrencyGroup()
    for run in (1, 2, 3):
        group.arrive(run)
    assert (group.running, list(group.pending), group.cancelled) == (1, [3], [2])


def test_queue_max_cancels_only_what_does_not_fit() -> None:
    group = ConcurrencyGroup("max", limit=2)
    for run in (1, 2, 3, 4):
        group.arrive(run)
    for _ in range(3):
        group.leave()
    assert (group.finished, group.cancelled) == ([1, 2, 3], [4])


def test_queue_max_and_cancel_in_progress_are_refused_together() -> None:
    with pytest.raises(ValueError, match="exclude"):
        ConcurrencyGroup("max", cancel_in_progress=True)


@given(st.lists(st.booleans(), max_size=30), st.booleans())
def test_with_the_default_queue_the_newest_run_always_gets_its_turn(
    arrivals: list[bool], cancel: bool
) -> None:
    group = ConcurrencyGroup(cancel_in_progress=cancel)
    newest = 0
    for arrives in arrivals:
        if arrives:
            newest += 1
            group.arrive(newest)
        else:
            group.leave()
    group.leave()
    group.leave()
    assert (group.finished[-1] if group.finished else 0) == newest
