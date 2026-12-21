"""Tests for Module 14 algorithm marker: SHARD_HANDOFF."""

from __future__ import annotations

import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

from lib.sharded_kv import ReplicaGroup, ShardConfig, ShardController


def test_shard_controller_routes_to_assigned_replica_group() -> None:
    controller = ShardController(10)
    assert controller.config_num == 1
    assert controller.reassign_shard(1, 200) == 2
    assert controller.get_group_for_shard(0) == 100
    assert controller.get_group_for_shard(1) == 200

    group100 = ReplicaGroup(100, [0])
    group200 = ReplicaGroup(200, [1])
    assert group100.put(0, "order_123", "DetailsA") is True
    assert group100.get(0, "order_123") == "DetailsA"
    assert group100.put(1, "order_456", "DetailsB") is False
    assert group100.get(1, "order_456") is None
    assert group200.put(1, "order_456", "DetailsB") is True
    assert group200.get(1, "order_456") == "DetailsB"


def test_shard_handoff_freezes_source_and_transfers_snapshot() -> None:
    group100 = ReplicaGroup(100, [0])
    group200 = ReplicaGroup(200, [])
    assert group100.put(0, "user_profile", "ActiveProfileData") is True

    snapshot = group100.freeze_and_extract_shard(0)
    assert snapshot == {"user_profile": "ActiveProfileData"}
    assert group100.active_shards == frozenset()
    assert group100.put(0, "user_profile", "NewStaleData") is False
    assert group100.get(0, "user_profile") is None

    group200.assign_shard(0, snapshot)
    assert group200.active_shards == frozenset({0})
    assert group200.get(0, "user_profile") == "ActiveProfileData"
    assert group200.put(0, "user_profile", "UpdatedProfileData") is True
    assert group200.get(0, "user_profile") == "UpdatedProfileData"


def test_shard_handoff_negative_and_edge_cases() -> None:
    group100 = ReplicaGroup(100, [0])
    with pytest.raises(RuntimeError, match="Group 100 does not own shard 1"):
        group100.freeze_and_extract_shard(1)

    group100.put(0, "k", "v")
    assert group100.freeze_and_extract_shard(0) == {"k": "v"}
    with pytest.raises(RuntimeError, match="Group 100 does not own shard 0"):
        group100.freeze_and_extract_shard(0)

    # get returns None for a missing key on an owned shard.
    group200 = ReplicaGroup(200, [0])
    assert group200.get(0, "missing") is None
    assert group200.get(1, "missing") is None
    assert group200.put(1, "k", "v") is False

    # Snapshot copies the entire shared store (baseline multi-shard scope).
    multi = ReplicaGroup(300, [0, 1])
    assert multi.put(0, "a", "1") is True
    assert multi.put(1, "b", "2") is True
    snap = multi.freeze_and_extract_shard(0)
    assert snap == {"a": "1", "b": "2"}
    assert multi.active_shards == frozenset({1})
    assert multi.put(0, "c", "3") is False
    assert multi.put(1, "c", "3") is True
    assert multi.get(0, "a") is None
    assert multi.get(1, "a") == "1"

    controller = ShardController(3)
    assert controller.get_group_for_shard(99) == 100
    assert controller.get_group_for_shard(-1) == 100
    assert controller.reassign_shard(2, 250) == 2
    assert controller.reassign_shard(2, 350) == 3
    assert controller.get_group_for_shard(2) == 350
    cfg = ShardConfig(config_num=controller.config_num, shards=[100, 100, 350])
    assert cfg.config_num == 3


@pytest.mark.parametrize("num_shards", [0, 1, 5, 10])
def test_shard_controller_assignment_property(num_shards: int) -> None:
    @given(
        ops=st.lists(
            st.tuples(st.integers(-2, 12), st.integers(100, 400)),
            max_size=20,
        )
    )
    @settings(max_examples=60, deadline=None)
    def check(ops: list[tuple[int, int]]) -> None:
        controller = ShardController(num_shards)
        model: dict[int, int] = {}
        config_num = 1
        for shard_id in range(num_shards):
            assert controller.get_group_for_shard(shard_id) == 100
        for shard_id, group_id in ops:
            config_num += 1
            assert controller.reassign_shard(shard_id, group_id) == config_num
            model[shard_id] = group_id
            for probe in range(-2, 13):
                assert controller.get_group_for_shard(probe) == model.get(probe, 100)
            assert controller.config_num == config_num

    check()


@given(
    writes=st.lists(
        st.tuples(st.text(min_size=1, max_size=4), st.text(min_size=1, max_size=6)),
        max_size=8,
    ),
    turns=st.integers(1, 6),
)
@settings(max_examples=80, deadline=None)
def test_shard_handoff_property_preserves_data_single_owner(
    writes: list[tuple[str, str]],
    turns: int,
) -> None:
    groups = [ReplicaGroup(100, [0]), ReplicaGroup(200, [])]
    owner = 0
    model: dict[str, str] = {}
    for turn in range(turns):
        current = groups[owner]
        other = groups[1 - owner]
        if writes:
            key, value = writes[turn % len(writes)]
            assert current.put(0, key, value) is True
            model[key] = value
        for key, value in model.items():
            assert current.get(0, key) == value
        snapshot = current.freeze_and_extract_shard(0)
        assert snapshot == model
        assert current.put(0, "frozen", "nope") is False
        assert current.get(0, "frozen") is None
        other.assign_shard(0, snapshot)
        for key, value in model.items():
            assert other.get(0, key) == value
        owners = [g for g in groups if 0 in g.active_shards]
        assert len(owners) == 1 and owners[0] is other
        owner = 1 - owner
