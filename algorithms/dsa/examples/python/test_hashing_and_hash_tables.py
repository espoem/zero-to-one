"""Tests for hashing and hash tables markers."""

from hypothesis import given, settings
from hypothesis import strategies as st

from lib.hashing_and_hash_tables import RobinHoodHashTable, rabin_karp_search, rabinKarpSearch


def _fnv_bucket(text: str, capacity: int) -> int:
    h = 2166136261
    encoded = text.encode("utf-16-be")
    for i in range(0, len(encoded), 2):
        h ^= (encoded[i] << 8) | encoded[i + 1]
        h = (h * 16777619) & 0xFFFFFFFF
    return h & (capacity - 1)


def test_robin_hood_basic_operations_and_missing_keys() -> None:
    table: RobinHoodHashTable[str, int] = RobinHoodHashTable(8)
    assert isinstance(table, RobinHoodHashTable)
    assert table.capacity == 8
    assert table.size == 0
    assert len(table) == 0

    table.set("apple", 100)
    table.set("banana", 200)
    table.set("cherry", 300)
    table.set("date", 400)
    assert table.size == 4
    assert table.get("apple") == 100
    assert table.get("banana") == 200
    assert table.get("cherry") == 300
    assert table.get("date") == 400
    assert table.get("elderberry") is None
    assert table.has("apple")
    assert not table.has("elderberry")
    assert not table.delete("elderberry")

    table.set("banana", 250)
    assert table.get("banana") == 250
    assert table.size == 4
    assert table.delete("banana")
    assert not table.has("banana")
    assert table.get("banana") is None
    assert not table.delete("banana")
    assert table.size == 3
    assert table.get("apple") == 100
    assert table.get("cherry") == 300
    assert table.get("date") == 400


def test_robin_hood_negative_capacity_rounding_and_backward_shift_cluster() -> None:
    assert RobinHoodHashTable(1).capacity == 1
    assert RobinHoodHashTable(5).capacity == 8
    assert RobinHoodHashTable(17).capacity == 32

    clusters: dict[int, list[str]] = {}
    for i in range(500):
        key = f"cluster_{i}"
        bucket = _fnv_bucket(key, 8)
        clusters.setdefault(bucket, []).append(key)
        if len(clusters[bucket]) >= 4:
            break
    colliding = next(keys[:4] for keys in clusters.values() if len(keys) >= 4)
    table: RobinHoodHashTable[str, int] = RobinHoodHashTable(8)
    for i, key in enumerate(colliding):
        table.set(key, i)
    assert table.capacity == 8
    assert table.size == 4
    # Delete the first occupant of the collision cluster; later displaced keys must survive.
    first = colliding[0]
    assert table.delete(first)
    for i, key in enumerate(colliding[1:], start=1):
        assert table.get(key) == i, f"backward shift lost displaced key {key}"
    assert table.get(first) is None
    assert table.size == 3
    # Reinserting the deleted key must still work with shifted DIBs.
    table.set(first, 99)
    assert table.get(first) == 99
    assert table.size == 4


def test_robin_hood_resize_preserves_all_entries() -> None:
    table: RobinHoodHashTable[str, int] = RobinHoodHashTable(4)
    for i in range(500):
        table.set(f"key_{i}", i * 10)
    assert table.size == 500
    assert table.capacity >= 512
    for i in range(500):
        assert table.get(f"key_{i}") == i * 10


@settings(deadline=None, max_examples=80, database=None)
@given(
    st.sampled_from([1, 2, 4, 8]),
    st.lists(
        st.tuples(
            st.sampled_from(["set", "get", "has", "delete"]),
            st.text(alphabet="abc", max_size=4),
            st.integers(min_value=-100, max_value=100),
        ),
        max_size=100,
    ),
)
def test_robin_hood_property_matches_dict_model(
    initial_capacity: int,
    operations: list[tuple[str, str, int]],
) -> None:
    table: RobinHoodHashTable[str, int] = RobinHoodHashTable(initial_capacity)
    model: dict[str, int] = {}
    seen_keys: set[str] = set()
    for op, key, value in operations:
        seen_keys.add(key)
        if op == "set":
            table.set(key, value)
            model[key] = value
        elif op == "get":
            assert table.get(key) == model.get(key)
        elif op == "has":
            assert table.has(key) == (key in model)
        else:
            assert table.delete(key) == (key in model)
            model.pop(key, None)
        assert table.size == len(model)
        assert table.capacity >= 1
        assert table.capacity & (table.capacity - 1) == 0
    for key in seen_keys:
        assert table.get(key) == model.get(key)
        assert table.has(key) == (key in model)


def test_rabin_karp_deterministic_edges_and_overlaps() -> None:
    assert rabinKarpSearch is rabin_karp_search
    assert rabin_karp_search("AABAACAADAABAABA", "AABA") == [0, 9, 12]
    assert rabin_karp_search("aaaa", "aa") == [0, 1, 2]
    assert rabin_karp_search("abc", "abcd") == []
    assert rabin_karp_search("abc", "") == []
    assert rabin_karp_search("", "a") == []
    assert rabin_karp_search("", "") == []
    assert rabin_karp_search("abc", "abc") == [0]
    assert rabin_karp_search("ababa", "ba") == [1, 3]
    assert rabin_karp_search("😀ab😀ab", "😀ab") == [0, 3]


def _naive_search(text: str, pattern: str) -> list[int]:
    if pattern == "":
        return []
    matches: list[int] = []
    start = 0
    while True:
        found = text.find(pattern, start)
        if found == -1:
            return matches
        matches.append(found)
        start = found + 1


@settings(deadline=None, max_examples=150, database=None)
@given(
    st.text(max_size=50),
    st.text(max_size=5),
)
def test_rabin_karp_property_matches_naive_search(text: str, pattern: str) -> None:
    assert rabin_karp_search(text, pattern) == _naive_search(text, pattern)
