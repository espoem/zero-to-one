"""Module 14: shard controller and replica-group shard handoff.

Port of ``examples/lib/sharded-kv.ts`` for the distributed-systems track.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field


@dataclass
class ShardConfig:
    config_num: int
    shards: list[int]
    groups: dict[int, list[str]] = field(default_factory=dict)


class ShardController:
    """Maps shard IDs to replica-group IDs and bumps configuration versions."""

    def __init__(self, num_shards: int = 10) -> None:
        self._config_num = 1
        self._shard_to_group: dict[int, int] = {s: 100 for s in range(num_shards)}

    @property
    def config_num(self) -> int:
        return self._config_num

    def get_group_for_shard(self, shard_id: int) -> int:
        return self._shard_to_group.get(shard_id, 100)

    def reassign_shard(self, shard_id: int, target_group_id: int) -> int:
        self._shard_to_group[shard_id] = target_group_id
        self._config_num += 1
        return self._config_num


class ReplicaGroup:
    """Localized Raft state-machine partition owning a set of shards."""

    def __init__(self, group_id: int, initial_shards: Sequence[int]) -> None:
        self.group_id = group_id
        self._store: dict[str, str] = {}
        self._active_shards: set[int] = set(initial_shards)

    @property
    def active_shards(self) -> frozenset[int]:
        return frozenset(self._active_shards)

    def assign_shard(self, shard_id: int, snapshot_data: Mapping[str, str]) -> None:
        self._active_shards.add(shard_id)
        for k, v in snapshot_data.items():
            self._store[k] = v

    def freeze_and_extract_shard(self, shard_id: int) -> dict[str, str]:
        if shard_id not in self._active_shards:
            raise RuntimeError(f"Group {self.group_id} does not own shard {shard_id}")
        self._active_shards.remove(shard_id)  # Freeze writes
        return dict(self._store)

    def put(self, shard_id: int, key: str, value: str) -> bool:
        if shard_id not in self._active_shards:
            return False
        self._store[key] = value
        return True

    def get(self, shard_id: int, key: str) -> str | None:
        if shard_id not in self._active_shards:
            return None
        return self._store.get(key)
