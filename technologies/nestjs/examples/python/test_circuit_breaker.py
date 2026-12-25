"""Tests for the circuit breaker."""

from hypothesis import given
from hypothesis import strategies as st

from lib.circuit_breaker import Breaker


def broken() -> Breaker:
    breaker = Breaker(max_failures=3, pause=10)
    for now in (1, 2, 3):
        breaker = breaker.record(breaker.epoch, now, success=False)
    return breaker


def test_one_probe_after_the_pause() -> None:
    breaker = broken()
    assert not breaker.allow(12)[1]
    probing, allowed = breaker.allow(13)
    assert allowed
    assert not probing.allow(13)[1]
    assert probing.record(probing.epoch, 14, success=True).allow(14)[1]


def test_a_late_answer_does_not_close_the_breaker() -> None:
    assert broken().record(1, 4, success=True).mode == "open"


@given(st.lists(st.integers(0, 4), max_size=200))
def test_a_dead_service_gets_at_most_one_call_per_pause(steps: list[int]) -> None:
    breaker = Breaker(max_failures=3, pause=10)
    now = calls = 0
    for step in steps:
        now += step
        breaker, allowed = breaker.allow(now)
        if allowed:
            calls += 1
            breaker = breaker.record(breaker.epoch, now, success=False)
    assert calls <= 3 + now // 10
