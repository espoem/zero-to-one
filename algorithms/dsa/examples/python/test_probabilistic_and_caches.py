"""Tests for Module 13 Python equivalents."""

import random

import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

from lib.probabilistic_and_caches import (
    BloomFilter,
    LRUCache,
    fnv1a,
    reservoir_sample,
)


def test_fnv1a_known_vectors_and_utf16_code_units() -> None:
    assert fnv1a("") == 0x811C9DC5
    assert fnv1a("a") == 0xE40C292C
    assert fnv1a("foobar") == 0xBF9CF968
    # Astral U+1F600 is a surrogate pair in JS charCodeAt/UTF-16.
    units = "\U0001f600".encode("utf-16-le", "surrogatepass")
    expected = 0x811C9DC5
    for i in range(0, len(units), 2):
        code_unit = units[i] | (units[i + 1] << 8)
        expected = ((expected ^ code_unit) * 0x01000193) & 0xFFFFFFFF
    assert fnv1a("\U0001f600") == expected


def test_bloom_filter_guarantees_zero_false_negatives() -> None:
    bloom = BloomFilter(1000, 7)
    items = ["apple", "banana", "cherry", "date", "elderberry"]
    for item in items:
        bloom.add(item)
    for item in items:
        assert bloom.has(item) is True
    assert bloom.has("non_existent_key_xyz") is False
    assert BloomFilter(64, 3).has("anything") is False
    bloom.add("apple")
    assert bloom.has("apple") is True


def test_bloom_filter_rejects_invalid_dimensions() -> None:
    with pytest.raises(ValueError, match="size_bits"):
        BloomFilter(0, 3)
    with pytest.raises(ValueError, match="size_bits"):
        BloomFilter(-8, 3)
    with pytest.raises(ValueError, match="num_hashes"):
        BloomFilter(64, 0)


@given(
    st.lists(
        st.text(min_size=1, max_size=20),
        min_size=1,
        max_size=30,
    )
)
@settings(max_examples=100, derandomize=True)
def test_bloom_filter_never_false_negative_property(items: list[str]) -> None:
    bloom = BloomFilter(2000, 7)
    for item in items:
        bloom.add(item)
    for item in items:
        assert bloom.has(item) is True


def test_lru_cache_eviction_and_recency() -> None:
    cache: LRUCache[str, int] = LRUCache(2)
    cache.put("a", 1)
    cache.put("b", 2)
    assert cache.get("a") == 1
    cache.put("c", 3)
    assert cache.get("b") is None
    assert cache.get("a") == 1
    assert cache.get("c") == 3
    assert cache.size == 2

    cache.put("a", 10)
    assert cache.get("a") == 10
    cache.put("d", 4)
    assert cache.get("c") is None
    assert cache.get("a") == 10
    assert cache.get("d") == 4

    single: LRUCache[str, int] = LRUCache(1)
    single.put("x", 1)
    single.put("y", 2)
    assert single.get("x") is None
    assert single.get("y") == 2
    assert single.size == 1


def test_lru_cache_rejects_non_positive_capacity() -> None:
    with pytest.raises(ValueError, match="positive"):
        LRUCache[str, int](0)
    with pytest.raises(ValueError, match="positive"):
        LRUCache[str, int](-1)


def _oracle_get(entries: list[tuple[int, int]], key: int) -> int | None:
    for idx, (entry_key, entry_value) in enumerate(entries):
        if entry_key == key:
            entries.pop(idx)
            entries.insert(0, (entry_key, entry_value))
            return entry_value
    return None


def _oracle_put(entries: list[tuple[int, int]], capacity: int, key: int, value: int) -> None:
    for idx, (entry_key, _) in enumerate(entries):
        if entry_key == key:
            entries.pop(idx)
            entries.insert(0, (key, value))
            return
    if len(entries) >= capacity:
        entries.pop()
    entries.insert(0, (key, value))


@given(
    st.lists(
        st.tuples(
            st.sampled_from(["get", "put"]),
            st.integers(min_value=0, max_value=4),
            st.integers(min_value=0, max_value=9),
        ),
        max_size=80,
    )
)
@settings(max_examples=100, derandomize=True)
def test_lru_cache_matches_reference_oracle_property(
    operations: list[tuple[str, int, int]],
) -> None:
    capacity = 3
    cache: LRUCache[int, int] = LRUCache(capacity)
    oracle: list[tuple[int, int]] = []
    for op, key, value in operations:
        if op == "get":
            assert cache.get(key) == _oracle_get(oracle, key)
        else:
            cache.put(key, value)
            _oracle_put(oracle, capacity, key, value)
        assert cache.size == len(oracle)
        assert cache.size <= capacity


def test_reservoir_sample_deterministic() -> None:
    stream = list(range(100))
    rng = random.Random(42)
    sample = reservoir_sample(stream, 5, rng.random)
    assert len(sample) == 5
    assert len(set(sample)) == 5
    assert set(sample) <= set(stream)

    source = [1, 2, 3]
    copy = reservoir_sample(source, 3)
    assert copy == source
    assert copy is not source
    assert reservoir_sample(source, 5) == source
    assert reservoir_sample(source, 0) == []
    assert reservoir_sample([], 0) == []

    fixed = reservoir_sample([10, 20, 30, 40], 2, lambda: 0.0)
    assert fixed == [40, 20]
    assert reservoir_sample([10, 20, 30, 40], 2, lambda: 0.999) == [10, 20]

    with pytest.raises(ValueError, match="non-negative"):
        reservoir_sample(source, -1)


@given(
    st.lists(
        st.integers(min_value=0, max_value=1000),
        unique=True,
        max_size=50,
    ),
    st.integers(min_value=0, max_value=10),
)
@settings(max_examples=80, derandomize=True)
def test_reservoir_sample_property(stream: list[int], k: int) -> None:
    rng = random.Random(7)
    sample = reservoir_sample(stream, k, rng.random)
    assert len(sample) == min(k, len(stream))
    assert set(sample) <= set(stream)
    assert len(set(sample)) == len(sample)
