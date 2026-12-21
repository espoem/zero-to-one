"""Tests for the binary counter amortization helper."""

from __future__ import annotations

from hypothesis import given, settings
from hypothesis import strategies as st

from lib.binary_counter import BinaryCounter, popcount


def test_binary_counter_potential_gives_amortized_cost_at_most_two() -> None:
    counter = BinaryCounter(24)
    total = 0
    for step in range(1, 5001):
        before = counter.ones
        flips = counter.increment()
        amortized = flips + (counter.ones - before)
        assert amortized <= 2, f"amortized cost {amortized} at step {step}"
        total += flips
    assert total == 2 * 5000 - popcount(5000)


def test_negative_alternating_increment_decrement_costs_k_plus_one_flips() -> None:
    k = 16
    counter = BinaryCounter(k + 1)
    for _ in range(2**k - 1):
        counter.increment()
    total = 0
    ops = 200
    for i in range(ops):
        total += counter.increment() if i % 2 == 0 else counter.decrement()
    assert total == ops * (k + 1)


@settings(max_examples=80, deadline=None, database=None)
@given(st.integers(min_value=0, max_value=10_000))
def test_popcount_matches_bin_count(n: int) -> None:
    assert popcount(n) == n.bit_count()
