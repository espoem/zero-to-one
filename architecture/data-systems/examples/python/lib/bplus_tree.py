"""B+Tree indexing engine (architecture/data-systems Module 02)."""

from __future__ import annotations

from bisect import bisect_left, bisect_right
from dataclasses import dataclass, field
from typing import Generic, TypeVar

K = TypeVar("K", str, int)
V = TypeVar("V")


@dataclass
class LeafNode(Generic[K, V]):
    keys: list[K] = field(default_factory=list)
    values: list[V] = field(default_factory=list)
    next: LeafNode[K, V] | None = None
    is_leaf: bool = True


@dataclass
class InternalNode(Generic[K, V]):
    keys: list[K] = field(default_factory=list)
    children: list[Node[K, V]] = field(default_factory=list)
    is_leaf: bool = False


Node = LeafNode[K, V] | InternalNode[K, V]


@dataclass(frozen=True)
class SplitResult(Generic[K, V]):
    promoted_key: K
    new_node: Node[K, V]


class BPlusTree(Generic[K, V]):
    """B+Tree of order M (maximum M children, M - 1 keys per node)."""

    def __init__(self, order: int = 4) -> None:
        if order < 3:
            raise ValueError("B+Tree order must be at least 3")
        self.order = order
        self.root: Node[K, V] = LeafNode()

    def get(self, key: K) -> V | None:
        curr = self.root
        while isinstance(curr, InternalNode):
            idx = bisect_right(curr.keys, key)
            curr = curr.children[idx]
        leaf = curr
        idx = bisect_left(leaf.keys, key)
        if idx < len(leaf.keys) and leaf.keys[idx] == key:
            return leaf.values[idx]
        return None

    def insert(self, key: K, value: V) -> None:
        split = self._insert_internal(self.root, key, value)
        if split is not None:
            new_root: InternalNode[K, V] = InternalNode(
                keys=[split.promoted_key],
                children=[self.root, split.new_node],
            )
            self.root = new_root

    def _insert_internal(self, node: Node[K, V], key: K, value: V) -> SplitResult[K, V] | None:
        if isinstance(node, LeafNode):
            idx = bisect_left(node.keys, key)
            if idx < len(node.keys) and node.keys[idx] == key:
                node.values[idx] = value
                return None

            node.keys.insert(idx, key)
            node.values.insert(idx, value)

            if len(node.keys) < self.order:
                return None

            mid = len(node.keys) // 2
            right_leaf: LeafNode[K, V] = LeafNode(
                keys=node.keys[mid:],
                values=node.values[mid:],
                next=node.next,
            )
            del node.keys[mid:]
            del node.values[mid:]
            node.next = right_leaf
            return SplitResult(promoted_key=right_leaf.keys[0], new_node=right_leaf)

        idx = bisect_right(node.keys, key)
        child_split = self._insert_internal(node.children[idx], key, value)
        if child_split is None:
            return None

        node.keys.insert(idx, child_split.promoted_key)
        node.children.insert(idx + 1, child_split.new_node)

        if len(node.children) <= self.order:
            return None

        mid = len(node.keys) // 2
        promoted_key = node.keys[mid]
        right_internal: InternalNode[K, V] = InternalNode(
            keys=node.keys[mid + 1 :],
            children=node.children[mid + 1 :],
        )
        del node.keys[mid:]
        del node.children[mid + 1 :]
        return SplitResult(promoted_key=promoted_key, new_node=right_internal)

    def range_scan(self, start_key: K, end_key: K) -> list[tuple[K, V]]:
        curr = self.root
        while isinstance(curr, InternalNode):
            idx = bisect_right(curr.keys, start_key)
            curr = curr.children[idx]

        results: list[tuple[K, V]] = []
        leaf: LeafNode[K, V] | None = curr
        while leaf is not None:
            for key, value in zip(leaf.keys, leaf.values, strict=True):
                if start_key <= key <= end_key:
                    results.append((key, value))
                elif key > end_key:
                    return results
            leaf = leaf.next
        return results
