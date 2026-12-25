"""Tests for the rate limit."""

from hypothesis import given
from hypothesis import strategies as st

from lib.rate_limit import Rate, take


@given(st.integers(1, 5), st.integers(1, 4), st.lists(st.integers(0, 6), max_size=40))
def test_no_window_contains_more_than_the_burst_and_one_request_per_interval(
    interval: int, burst: int, pauses: list[int]
) -> None:
    rate = Rate(interval, burst)
    allowed: list[int] = []
    free: float = 0
    now = 0
    for pause in pauses:
        now += pause
        free, wait = take(free, now, rate)
        if wait == 0:
            allowed.append(now)
        else:
            assert take(free, now + wait, rate)[1] == 0  # the promise is true
    for i, start in enumerate(allowed):
        for j, end in enumerate(allowed[i:]):
            assert j + 1 <= burst + (end - start) // interval


def test_a_quiet_time_gives_back_the_burst_and_nothing_more() -> None:
    free: float = 0
    waits = []
    for now in (1000, 1000, 1000, 1000, 1010):
        free, wait = take(free, now, Rate(10, 3))
        waits.append(wait)
    assert waits == [0, 0, 0, 10, 0]
