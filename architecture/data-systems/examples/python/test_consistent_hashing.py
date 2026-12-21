"""Tests for ConsistentHashRing (CONSISTENT_HASH_LOOKUP)."""

import string

from hypothesis import given, settings
from hypothesis import strategies as st

from lib.consistent_hashing import ConsistentHashRing


def test_hash_matches_javascript_avalanche_mixing() -> None:
    ring = ConsistentHashRing()
    assert ring.hash("hello") == 2290972270
    assert ring.hash("user_0") == 3419971846
    assert ring.hash("node-A#vn0") == 3628776462
    assert ring.hash("key_0") == 627978822


def test_distribution_and_minimal_migration_with_virtual_nodes() -> None:
    ring = ConsistentHashRing(128)
    nodes = ["node-A", "node-B", "node-C", "node-D"]
    for node in nodes:
        ring.add_node(node)

    counts = {node: 0 for node in nodes}
    total_keys = 10000
    for index in range(total_keys):
        counts[ring.get_node(f"key_{index}")] += 1
    average = total_keys / len(nodes)
    for count in counts.values():
        assert abs(count - average) / average < 0.25

    migration_ring = ConsistentHashRing(128)
    for node in ["node-1", "node-2", "node-3", "node-4"]:
        migration_ring.add_node(node)
    initial = {f"user_{index}": migration_ring.get_node(f"user_{index}") for index in range(5000)}
    migration_ring.add_node("node-5")
    migrated = 0
    for key, old_node in initial.items():
        new_node = migration_ring.get_node(key)
        if new_node != old_node:
            migrated += 1
            assert new_node == "node-5"
    fraction = migrated / len(initial)
    assert 0.12 < fraction < 0.28


def test_empty_ring_and_removal_edges() -> None:
    ring = ConsistentHashRing(8)
    try:
        ring.get_node("k")
    except RuntimeError as exc:
        assert "empty" in str(exc)
    else:
        raise AssertionError("expected empty ring error")

    ring.add_node("n1")
    ring.add_node("n2")
    ring.add_node("n1")
    assert ring.get_node("k") in {"n1", "n2"}
    ring.remove_node("n1")
    for index in range(100):
        assert ring.get_node(f"k{index}") == "n2"
    ring.remove_node("n2")
    try:
        ring.get_node("k")
    except RuntimeError:
        pass
    else:
        raise AssertionError("expected empty ring error after removals")


@settings(max_examples=50)
@given(
    keys=st.lists(
        st.text(alphabet=string.ascii_lowercase + string.digits, min_size=1, max_size=8),
        max_size=60,
    )
)
def test_property_adding_and_removing_node_only_moves_affected_keys(
    keys: list[str],
) -> None:
    ring = ConsistentHashRing(24)
    for node in ["node-1", "node-2", "node-3"]:
        ring.add_node(node)
    before = {key: ring.get_node(key) for key in keys}
    assert all(ring.get_node(key) == before[key] for key in keys)

    ring.add_node("node-4")
    after_add = {key: ring.get_node(key) for key in keys}
    for key in keys:
        assert after_add[key] in {before[key], "node-4"}
        if after_add[key] != before[key]:
            assert after_add[key] == "node-4"

    ring.remove_node("node-4")
    for key in keys:
        assert ring.get_node(key) == before[key]
