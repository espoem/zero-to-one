"""Tests for idempotent RPC dedupe, jitter backoff and phi failure detector."""

from __future__ import annotations

from hypothesis import given, settings
from hypothesis import strategies as st

from lib.rpc_and_detectors import (
    IdempotentRpcServer,
    PhiAccrualFailureDetector,
    decorrelated_jitter_backoff,
    full_jitter_backoff,
)


def test_idempotency_table_executes_retried_rpc_once() -> None:
    balance = 1000

    def handler(req: dict[str, int]) -> dict[str, int]:
        nonlocal balance
        balance += req["amount"]
        return {"balance": balance}

    server = IdempotentRpcServer[dict[str, int], dict[str, int]](handler)
    call1 = server.execute("client_A", 1, {"amount": 500})
    assert call1.res["balance"] == 1500
    assert call1.replayed is False
    assert server.total_executions == 1

    call2 = server.execute("client_A", 1, {"amount": 500})
    assert call2.res["balance"] == 1500
    assert call2.replayed is True
    assert server.total_executions == 1

    call3 = server.execute("client_A", 2, {"amount": 100})
    assert call3.res["balance"] == 1600
    assert call3.replayed is False
    assert server.total_executions == 2


def test_jitter_backoff_spreads_retry_delays_within_bounds() -> None:
    sleep0 = full_jitter_backoff(0, 100, 1000, lambda: 0.5)
    sleep3 = full_jitter_backoff(3, 100, 1000, lambda: 0.5)
    assert sleep0 <= 100
    assert sleep3 <= 800
    decorr1 = decorrelated_jitter_backoff(200, 100, 5000, lambda: 0.5)
    assert 100 <= decorr1 <= 600


def test_phi_accrual_detector_scales_with_elapsed_delay() -> None:
    detector = PhiAccrualFailureDetector(10)
    samples = [98, 102, 100, 95, 105, 99, 101, 100, 97, 103]
    clock = 1000.0
    detector.heartbeat(clock)
    for interval in samples:
        clock += interval
        detector.heartbeat(clock)
    assert detector.phi(clock) == 0
    phi_small = detector.phi(clock + 120)
    phi_high = detector.phi(clock + 500)
    assert phi_small < phi_high
    assert phi_high > 3.0


@settings(max_examples=100, deadline=None, database=None)
@given(
    st.integers(min_value=0, max_value=20),
    st.integers(min_value=0, max_value=1000),
)
def test_full_jitter_backoff_is_bounded_by_exponential_cap(attempt: int, unit: int) -> None:
    random_value = unit / 1000.0
    value = full_jitter_backoff(attempt, 100, 5000, lambda: random_value)
    max_wait = min(5000.0, 100.0 * (2.0**attempt))
    assert 0 <= value <= int(max_wait)
