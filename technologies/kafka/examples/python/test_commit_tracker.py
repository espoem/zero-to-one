import pytest
from hypothesis import given
from hypothesis import strategies as st

from lib.commit_tracker import CommitTracker


def _run_strategy() -> st.SearchStrategy[tuple[list[int], list[int]]]:
    return (
        st.lists(st.integers(min_value=0, max_value=40), min_size=1, max_size=12, unique=True)
        .map(sorted)
        .flatmap(
            lambda offsets: st.permutations(offsets).flatmap(
                lambda perm: st.integers(min_value=0, max_value=len(perm)).map(
                    lambda length: (offsets, perm[:length])
                )
            )
        )
    )


@given(_run_strategy())
def test_the_committed_position_never_passes_an_unfinished_record(
    run: tuple[list[int], list[int]],
) -> None:
    offsets, order = run
    tracker = CommitTracker(0)
    for offset in offsets:
        tracker.start(offset)
    finished: set[int] = set()
    for offset in order:
        tracker.finish(offset)
        finished.add(offset)
        open_offset = next((candidate for candidate in offsets if candidate not in finished), None)
        earlier_done = [
            candidate for candidate in offsets if open_offset is None or candidate < open_offset
        ]
        expected = 0 if not earlier_done else earlier_done[-1] + 1
        assert tracker.position == expected


def test_one_slow_record_holds_the_commit_back_and_then_releases_all_finished_ones() -> None:
    tracker = CommitTracker(10)
    for offset in (10, 11, 12):
        tracker.start(offset)
    tracker.finish(11)
    tracker.finish(12)
    assert tracker.position == 10
    tracker.finish(10)
    assert tracker.position == 13


def test_a_record_that_was_never_started_cannot_be_finished() -> None:
    with pytest.raises(ValueError, match="not in progress"):
        CommitTracker(0).finish(0)
