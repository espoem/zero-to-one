from hypothesis import given
from hypothesis import strategies as st

from lib.rate_limits import FixedWindow, Gcra


def test_a_fixed_window_lets_twice_the_limit_through_at_its_border() -> None:
    limiter = FixedWindow(10, 60)

    def allowed(now: int, requests: int) -> int:
        return [limiter.request(now) for _ in range(requests)].count(0)

    assert allowed(0, 1) == 1
    assert allowed(59, 20) == 9
    assert allowed(60, 20) == 10, "19 requests within one second"
    assert limiter.request(61) == 59


def test_gcra_allows_a_burst_and_then_one_request_per_interval() -> None:
    limiter = Gcra(10, 3)
    assert [limiter.request(0) for _ in range(4)] == [0, 0, 0, 10]
    assert limiter.request(9) == 1
    assert limiter.request(10) == 0
    assert [limiter.request(1000) for _ in range(4)] == [0, 0, 0, 10], "full again"


@given(st.lists(st.integers(0, 15), max_size=80), st.integers(1, 10), st.integers(1, 5))
def test_gcra_never_allows_more_than_the_burst_plus_one_request_per_interval(
    pauses: list[int], interval: int, burst: int
) -> None:
    limiter = Gcra(interval, burst)
    accepted: list[int] = []
    now = 0
    for pause in pauses:
        now += pause
        if limiter.request(now) == 0:
            accepted.append(now)
    for i, start in enumerate(accepted):
        for more, end in enumerate(accepted[i:], start=1):
            assert more <= burst + (end - start) // interval


@given(st.lists(st.integers(0, 5), max_size=40))
def test_a_refused_caller_that_waits_as_told_is_allowed(pauses: list[int]) -> None:
    limiter = Gcra(7, 2)
    now = 0
    for pause in pauses:
        now += pause
        if wait := limiter.request(now):
            now += wait
            assert limiter.request(now) == 0
