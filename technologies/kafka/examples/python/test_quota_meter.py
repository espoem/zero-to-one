from hypothesis import given
from hypothesis import strategies as st

from lib.quota_meter import QuotaMeter


def test_a_short_burst_is_free_a_lasting_rate_above_the_quota_is_delayed() -> None:
    meter = QuotaMeter(1000)
    assert meter.record(10_000, 0) == 0
    assert meter.record(1000, 0) == 1000, "now 11,000 bytes stand in a window of 10 seconds"


@given(st.lists(st.integers(min_value=1, max_value=1000), min_size=1, max_size=200))
def test_a_client_with_small_requests_that_waits_as_told_keeps_to_its_quota_after_the_free_start(
    requests: list[int],
) -> None:
    meter = QuotaMeter(1000)
    now = 0
    sent = 0
    for size in requests:
        now += meter.record(size, now)
        sent += size
        # The free start is ten seconds. Rounding costs at most half a millisecond per request.
        assert sent <= 10_000 + now + len(requests)


def test_with_large_requests_a_client_stays_above_its_quota_although_it_waits() -> None:
    meter = QuotaMeter(1000)
    now = 0
    for _ in range(100):
        now += meter.record(30_000, now)
        now += meter.record(10_000, now)
    average = (100 * 40_000) / (now / 1000)
    assert average > 1300, f"{average} bytes per second with a quota of 1000"
