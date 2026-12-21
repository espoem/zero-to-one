"""Module 11: G-Counter and observed-remove set (OR-Set) CRDTs.

Port of ``examples/lib/crdts.ts`` for the distributed-systems track.
"""

from __future__ import annotations

from typing import Generic, TypeVar

T = TypeVar("T")


class GCounter:
    """Grow-only counter keyed by node id; merge takes coordinate-wise maximum."""

    def __init__(self, node_id: str) -> None:
        self.node_id = node_id
        self.counts: dict[str, int] = {}

    def inc(self, val: int = 1) -> None:
        cur = self.counts.get(self.node_id, 0)
        self.counts[self.node_id] = cur + val

    def value(self) -> int:
        return sum(self.counts.values())

    @staticmethod
    def merge(a: GCounter, b: GCounter) -> GCounter:
        res = GCounter("merged")
        all_keys = set(a.counts) | set(b.counts)
        for k in all_keys:
            res.counts[k] = max(a.counts.get(k, 0), b.counts.get(k, 0))
        return res


class ORSet(Generic[T]):
    """Observed-Remove Set with Add-Wins semantics."""

    def __init__(self) -> None:
        self.add_set: dict[T, set[str]] = {}
        self.tombstone_set: set[str] = set()

    def add(self, elem: T, tag: str) -> None:
        tags = self.add_set.get(elem)
        if tags is None:
            tags = set()
            self.add_set[elem] = tags
        tags.add(tag)

    def remove(self, elem: T) -> None:
        tags = self.add_set.get(elem)
        if tags is not None:
            for tag in tags:
                self.tombstone_set.add(tag)

    def has(self, elem: T) -> bool:
        tags = self.add_set.get(elem)
        if tags is None:
            return False
        return any(tag not in self.tombstone_set for tag in tags)

    def merge(self, other: ORSet[T]) -> None:
        for elem, tags in other.add_set.items():
            my_tags = self.add_set.get(elem)
            if my_tags is None:
                my_tags = set()
                self.add_set[elem] = my_tags
            my_tags.update(tags)
        self.tombstone_set.update(other.tombstone_set)
