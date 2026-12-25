"""Tests for the feed."""

from hypothesis import given
from hypothesis import strategies as st

from lib.event_feed import Feed


@given(st.integers(1, 5), st.integers(0, 12), st.integers(0, 15))
def test_a_client_that_comes_back_gets_every_missed_event_once_or_has_to_reload(
    size: int, published: int, seen: int
) -> None:
    feed = Feed[str](size)
    for number in range(1, published + 1):
        assert feed.publish(f"event {number}") == number
    missed = [(number, f"event {number}") for number in range(seen + 1, published + 1)]
    possible = seen <= published and len(missed) <= size
    assert feed.after(seen) == (missed if possible else None)
