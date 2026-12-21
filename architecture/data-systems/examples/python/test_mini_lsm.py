"""Tests for MiniLSM and its Bloom filter (LSM_COMPACT)."""

import string

from hypothesis import given, settings
from hypothesis import strategies as st

from lib.mini_lsm import MiniLSM, SimpleBloomFilter


def test_flush_tombstones_and_compaction() -> None:
    lsm = MiniLSM(memtable_threshold=3)
    lsm.put("k1", "v1")
    lsm.put("k2", "v2")
    lsm.put("k3", "v3")
    assert lsm.memtable == {}
    assert len(lsm.sstables) == 1
    assert [entry.key for entry in lsm.sstables[0].entries] == ["k1", "k2", "k3"]
    assert lsm.get("k1") == "v1"
    assert lsm.get("missing") is None

    lsm.put("k1", "v1_updated")
    lsm.delete("k2")
    lsm.put("k4", "v4")
    assert len(lsm.sstables) == 2
    assert lsm.get("k1") == "v1_updated"
    assert lsm.get("k2") is None
    assert lsm.get("k4") == "v4"

    lsm.compact()
    assert len(lsm.sstables) == 1
    assert [(entry.key, entry.value) for entry in lsm.sstables[0].entries] == [
        ("k1", "v1_updated"),
        ("k3", "v3"),
        ("k4", "v4"),
    ]


def test_empty_operations_and_tombstone_lifecycle() -> None:
    lsm = MiniLSM(memtable_threshold=2)
    lsm.flush()
    lsm.compact()
    assert lsm.sstables == []
    assert lsm.get("absent") is None

    lsm.delete("ghost")
    lsm.put("ghost", "alive")
    assert lsm.get("ghost") == "alive"
    lsm.put("keep", "value")
    assert len(lsm.sstables) == 1
    assert lsm.get("ghost") == "alive"

    lsm.delete("ghost")
    assert lsm.get("ghost") is None
    lsm.flush()
    assert lsm.get("ghost") is None
    assert len(lsm.sstables) == 2
    lsm.compact()
    assert [(entry.key, entry.value) for entry in lsm.sstables[0].entries] == [("keep", "value")]


def test_bloom_filter_has_no_false_negatives_and_uses_stable_hashes() -> None:
    bloom = SimpleBloomFilter(256)
    for key in ["alpha", "beta", "gamma", "delta"]:
        bloom.add(key)
    for key in ["alpha", "beta", "gamma", "delta"]:
        assert bloom.might_contain(key)
    assert bloom._hash1("alpha") == 171
    assert bloom._hash2("alpha") == 43
    assert bloom._hash1("beta") == 57
    assert bloom._hash2("beta") == 161


@settings(max_examples=120)
@given(
    operations=st.lists(
        st.tuples(
            st.sampled_from(["put", "delete"]),
            st.text(alphabet="abcd", min_size=1, max_size=3),
            st.text(alphabet=string.ascii_uppercase, min_size=1, max_size=5),
        ),
        min_size=0,
        max_size=60,
    ),
    threshold=st.integers(min_value=1, max_value=5),
)
def test_property_puts_and_deletes_match_dict_oracle(
    operations: list[tuple[str, str, str]],
    threshold: int,
) -> None:
    lsm = MiniLSM(memtable_threshold=threshold)
    model: dict[str, str] = {}
    seen_keys: set[str] = set()

    for operation, key, value in operations:
        seen_keys.add(key)
        if operation == "put":
            lsm.put(key, value)
            model[key] = value
        else:
            lsm.delete(key)
            model.pop(key, None)

    for sstable in lsm.sstables:
        keys = [entry.key for entry in sstable.entries]
        assert keys == sorted(keys)
        assert len(keys) == len(set(keys))
        for key in keys:
            assert sstable.filter.might_contain(key)

    lsm.flush()
    sstable_count = len(lsm.sstables)
    lsm.compact()
    if sstable_count >= 2:
        assert len(lsm.sstables) == 1
    else:
        assert len(lsm.sstables) <= 1

    for key, value in model.items():
        assert lsm.get(key) == value
    for key in seen_keys - model.keys():
        assert lsm.get(key) is None
    for entry in lsm.sstables[0].entries if lsm.sstables else []:
        if entry.value is None:
            assert entry.key not in model
            assert lsm.get(entry.key) is None
        else:
            assert entry.key in model
            assert model[entry.key] == entry.value


@settings(max_examples=60)
@given(st.lists(st.text(alphabet=string.ascii_letters, max_size=8), max_size=30))
def test_property_bloom_filter_never_forgets_keys(keys: list[str]) -> None:
    bloom = SimpleBloomFilter(64)
    for key in keys:
        bloom.add(key)
    for key in keys:
        assert bloom.might_contain(key)
