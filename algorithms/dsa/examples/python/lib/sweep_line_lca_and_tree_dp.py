"""Modules 04-06 markers: elementary/3-way sorting, Kadane, sweep-line overlap,
Morris traversal, binary lifting, and Fenwick tree."""

import math
from collections.abc import Sequence
from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class Interval:
    id: str
    start: int
    end: int


def swipe_max_overlap(intervals: Sequence[Interval]) -> int:
    """Peak overlap depth of half-open intervals [start, end).

    Events at equal coordinates are ordered with closing delta -1 before
    opening delta +1, so merely touching intervals never overlap.
    """
    events: list[tuple[int, int]] = []
    for interval in intervals:
        events.append((interval.start, 1))
        events.append((interval.end, -1))
    events.sort()
    active = 0
    peak = 0
    for _, delta in events:
        active += delta
        if active > peak:
            peak = active
    return peak


@dataclass(slots=True)
class Tree:
    parent: list[int]
    depth: list[int]
    children: list[list[int]]


def build_tree(num_nodes: int, parent: Sequence[int]) -> Tree:
    """Build a rooted tree from parent pointers where parent[v] < v for v >= 1."""
    if num_nodes < 0:
        raise ValueError("num_nodes must be non-negative")
    if len(parent) < num_nodes:
        raise ValueError("parent array is shorter than num_nodes")
    parent_list = list(parent[:num_nodes])
    children: list[list[int]] = [[] for _ in range(num_nodes)]
    depth = [0] * num_nodes
    for v in range(1, num_nodes):
        p = parent_list[v]
        if not 0 <= p < v:
            raise ValueError(f"parent[{v}]={p} must be in [0, {v})")
        children[p].append(v)
        depth[v] = depth[p] + 1
    return Tree(parent=parent_list, depth=depth, children=children)


def lca_climb(tree: Tree, u: int, v: int) -> int:
    """Lowest common ancestor by raising deeper nodes, then climbing together."""
    while tree.depth[u] > tree.depth[v]:
        u = tree.parent[u]
    while tree.depth[v] > tree.depth[u]:
        v = tree.parent[v]
    while u != v:
        u = tree.parent[u]
        v = tree.parent[v]
    return u


class BinaryLifting:
    """Binary-lifting LCA structure: O(n log n) preprocessing, O(log n) queries."""

    __slots__ = ("_up", "_depth")

    def __init__(self, tree: Tree) -> None:
        n = len(tree.parent)
        levels = 1 if n <= 1 else math.ceil(math.log2(n)) + 1
        self._depth = list(tree.depth)
        self._up: list[list[int]] = [[0] * n for _ in range(levels)]
        for v in range(n):
            self._up[0][v] = tree.parent[v]
        for k in range(1, levels):
            prev = self._up[k - 1]
            row = self._up[k]
            for v in range(n):
                row[v] = prev[prev[v]]

    def lca(self, u0: int, v0: int) -> int:
        u, v = u0, v0
        if self._depth[u] < self._depth[v]:
            u, v = v, u
        diff = self._depth[u] - self._depth[v]
        k = 0
        while diff > 0:
            if diff & 1:
                u = self._up[k][u]
            k += 1
            diff >>= 1
        if u == v:
            return u
        for k in range(len(self._up) - 1, -1, -1):
            if self._up[k][u] != self._up[k][v]:
                u = self._up[k][u]
                v = self._up[k][v]
        return self._up[0][u]


swipeMaxOverlap = swipe_max_overlap

buildTree = build_tree

lcaClimb = lca_climb
