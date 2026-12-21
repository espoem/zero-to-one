"""Leaderless quorum replication and read repair (architecture/data-systems Module 07)."""

from __future__ import annotations

from dataclasses import dataclass, field


@dataclass
class RecordVersion:
    value: str
    version: int


@dataclass
class ReplicaNode:
    id: int
    storage: dict[str, RecordVersion] = field(default_factory=dict)

    def write(self, key: str, value: str, version: int) -> bool:
        existing = self.storage.get(key)
        if existing is None or version >= existing.version:
            self.storage[key] = RecordVersion(value=value, version=version)
            return True
        return False

    def read(self, key: str) -> RecordVersion | None:
        return self.storage.get(key)


class QuorumCluster:
    """Replica ring with configurable write/read quorums and synchronous read repair."""

    def __init__(self, n: int = 5) -> None:
        self.n = n
        self.nodes: list[ReplicaNode] = [ReplicaNode(i) for i in range(n)]

    def write_quorum(
        self,
        key: str,
        value: str,
        version: int,
        w: int,
        target_nodes: list[int] | None = None,
    ) -> bool:
        targets = (
            [self.nodes[node_id] for node_id in target_nodes]
            if target_nodes is not None
            else self.nodes
        )
        acks = 0
        for node in targets:
            if node.write(key, value, version):
                acks += 1
                if acks >= w:
                    return True
        return acks >= w

    def read_quorum(
        self,
        key: str,
        r: int,
        target_nodes: list[int] | None = None,
        enable_read_repair: bool = True,
    ) -> RecordVersion | None:
        targets = (
            [self.nodes[node_id] for node_id in target_nodes]
            if target_nodes is not None
            else self.nodes
        )
        responses: list[tuple[ReplicaNode, RecordVersion | None]] = []

        for node in targets:
            responses.append((node, node.read(key)))
            if len(responses) >= r:
                break

        if len(responses) < r:
            raise RuntimeError(
                f"Read quorum failed: only {len(responses)} nodes available, required {r}"
            )

        highest: RecordVersion | None = None
        for _, record in responses:
            if record is not None and (highest is None or record.version > highest.version):
                highest = record

        if enable_read_repair and highest is not None:
            for node, record in responses:
                if record is None or record.version < highest.version:
                    node.write(key, highest.value, highest.version)

        return highest
