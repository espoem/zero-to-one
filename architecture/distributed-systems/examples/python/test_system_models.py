"""Tests for Two Generals and CAP partition models."""

from __future__ import annotations

from hypothesis import given, settings
from hypothesis import strategies as st

from lib.system_models import PartitionedKVStore, simulate_two_generals


def test_two_generals_lossy_channel_prevents_common_knowledge() -> None:
    result = simulate_two_generals(10, 1.0)
    assert result.agreed is False
    assert result.total_acks == 0


def test_cap_cp_rejects_minority_writes_to_preserve_consistency() -> None:
    store = PartitionedKVStore(["A", "B", "C"])
    assert store.write_cp("A", 100) is True
    assert store.read("A") == 100
    assert store.read("B") == 100

    store.set_partition("A", 2)
    store.set_partition("B", 1)
    store.set_partition("C", 1)
    assert store.write_cp("A", 200) is False
    assert store.read("A") == 100
    assert store.write_cp("B", 300) is True
    assert store.read("B") == 300
    assert store.read("C") == 300


def test_cap_ap_accepts_divergent_partition_writes() -> None:
    store = PartitionedKVStore(["A", "B"])
    store.set_partition("A", 1)
    store.set_partition("B", 2)
    assert store.write_ap("A", 111) is True
    assert store.write_ap("B", 222) is True
    assert store.read("A") == 111
    assert store.read("B") == 222
    assert store.read("A") != store.read("B")


@settings(max_examples=80, deadline=None, database=None)
@given(st.floats(min_value=0.0, max_value=1.0, allow_nan=False, allow_infinity=False))
def test_two_generals_single_drop_probability_never_exceeds_three_acks_per_round(
    drop_rate: float,
) -> None:
    result = simulate_two_generals(5, drop_rate, lambda: 0.5)
    assert 0 <= result.rounds_used <= 5
    assert 0 <= result.total_acks <= 15
    assert result.agreed in (True, False)
