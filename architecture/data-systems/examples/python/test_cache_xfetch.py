"""Tests for XFetchCache (XFETCH_SHOULD_RECOMPUTE)."""

import math

from hypothesis import given, settings
from hypothesis import strategies as st

from lib.cache_xfetch import CacheEntry, XFetchCache


def test_xfetch_far_and_imminent_expiration() -> None:
    cache: XFetchCache[str] = XFetchCache()
    cache.set("product_42", "iPhone 18", 5000, 100, 10000)
    entry = cache.get("product_42", 11000)
    assert entry is not None
    assert entry.value == "iPhone 18"
    assert entry.expiry_time == 15000
    assert entry.delta == 100

    assert cache.should_recompute(entry, 1.0, 11000, 0.5) is False
    assert cache.should_recompute(entry, 1.0, 14950, 0.5) is True
    assert cache.should_recompute(entry, 1.0, 15000, 0.99) is True
    assert cache.should_recompute(entry, 0.0, 14999, 0.0001) is False
    assert cache.get("missing", 0) is None


def test_xfetch_clamps_zero_random_and_counts_computations() -> None:
    cache: XFetchCache[str] = XFetchCache()
    entry = CacheEntry(value="x", delta=100, expiry_time=1000)
    assert cache.should_recompute(entry, 1.0, 999, 0.0) is True
    assert cache.should_recompute(entry, 1.0, 0, 0.0) is False
    assert cache.should_recompute(entry, 1.0, 1000, 1.0) is True

    assert cache.compute_value("k") == "computed_value_for_k"
    assert cache.compute_value("k") == "computed_value_for_k"
    assert cache.db_query_count == 2


@settings(max_examples=120)
@given(
    delta=st.integers(min_value=0, max_value=2000),
    beta=st.floats(min_value=0.0, max_value=5.0, allow_nan=False, allow_infinity=False),
    expiry=st.integers(min_value=-10000, max_value=10000),
    now=st.integers(min_value=-10000, max_value=10000),
    rand=st.floats(min_value=0.0, max_value=1.0, allow_nan=False, allow_infinity=False),
)
def test_property_matches_xfetch_formula(
    delta: int,
    beta: float,
    expiry: int,
    now: int,
    rand: float,
) -> None:
    cache: XFetchCache[int] = XFetchCache()
    entry = CacheEntry(value=7, delta=delta, expiry_time=expiry)
    result = cache.should_recompute(entry, beta, now, rand)

    remaining = expiry - now
    if remaining <= 0:
        expected = True
    else:
        safe_rand = max(rand, 0.0001)
        early_window = -beta * delta * math.log(safe_rand)
        expected = early_window > remaining
    assert result is expected
