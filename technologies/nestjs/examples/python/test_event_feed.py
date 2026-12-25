"""Tests for the event feed."""

from hypothesis import given
from hypothesis import strategies as st

from lib.event_feed import Feed


def test_after_a_restart_old_ids_mean_nothing() -> None:
    feed = Feed[str](run=2, keep=10)
    for data in "xyz":
        feed.publish(data)
    assert feed.resume(run=1, seen=2) is None


@given(st.integers(0, 30), st.integers(1, 10), st.data())
def test_a_client_never_has_a_gap_without_knowing_it(
    n: int, keep: int, data: st.DataObject
) -> None:
    seen = data.draw(st.integers(0, n))
    feed = Feed[int](run=1, keep=keep)
    for i in range(1, n + 1):
        feed.publish(i)
    missed = feed.resume(1, seen)
    if missed is None:
        assert n - seen > keep
    else:
        assert [value for _, value in missed] == list(range(seen + 1, n + 1))
