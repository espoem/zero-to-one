"""Modules 07-08 markers: topological sort, Tarjan SCC, 0-1 BFS, Dijkstra,
Bellman-Ford, and Kruskal MST."""

import heapq
import math
from collections.abc import Sequence
from dataclasses import dataclass

from lib.graph_traversals import _validate_nodes, _validate_source


def dijkstra(
    num_nodes: int,
    edges: Sequence[tuple[int, int, float]],
    source: int,
) -> list[float]:
    """Single-source shortest paths for non-negative weights using lazy heap."""
    _validate_nodes(num_nodes, edges)
    _validate_source(num_nodes, source)
    adjacency: list[list[tuple[int, float]]] = [[] for _ in range(num_nodes)]
    for u, v, weight in edges:
        if weight < 0:
            raise ValueError(f"Dijkstra requires non-negative weights, got {weight}")
        adjacency[u].append((v, weight))

    dist: list[float] = [math.inf] * num_nodes
    dist[source] = 0
    pq: list[tuple[float, int]] = [(0, source)]
    while pq:
        d, u = heapq.heappop(pq)
        if d > dist[u]:
            continue
        for v, weight in adjacency[u]:
            candidate = d + weight
            if candidate < dist[v]:
                dist[v] = candidate
                heapq.heappush(pq, (dist[v], v))
    return dist


@dataclass(frozen=True, slots=True)
class BellmanFordResult:
    dist: list[float]
    has_negative_cycle: bool

    @property
    def hasNegativeCycle(self) -> bool:
        return self.has_negative_cycle


def bellman_ford(
    num_nodes: int,
    edges: Sequence[tuple[int, int, float]],
    source: int,
) -> BellmanFordResult:
    """Bellman-Ford shortest paths plus reachable negative-cycle detection."""
    _validate_nodes(num_nodes, edges)
    _validate_source(num_nodes, source)
    dist: list[float] = [math.inf] * num_nodes
    dist[source] = 0

    for _ in range(num_nodes - 1):
        changed = False
        for u, v, weight in edges:
            if dist[u] != math.inf and dist[u] + weight < dist[v]:
                dist[v] = dist[u] + weight
                changed = True
        if not changed:
            break

    has_negative_cycle = False
    for u, v, weight in edges:
        if dist[u] != math.inf and dist[u] + weight < dist[v]:
            has_negative_cycle = True
            break

    return BellmanFordResult(dist=dist, has_negative_cycle=has_negative_cycle)


class DisjointSetUnion:
    """Disjoint-set union with iterative path compression and union by rank."""

    __slots__ = ("_parent", "_rank")

    def __init__(self, size: int) -> None:
        if size < 0:
            raise ValueError("size must be non-negative")
        self._parent = list(range(size))
        self._rank = [0] * size

    def _check(self, x: int) -> None:
        if not 0 <= x < len(self._parent):
            raise IndexError(f"node {x} out of range for {len(self._parent)} nodes")

    def find(self, x: int) -> int:
        self._check(x)
        root = x
        while self._parent[root] != root:
            root = self._parent[root]
        while self._parent[x] != root:
            nxt = self._parent[x]
            self._parent[x] = root
            x = nxt
        return root

    def union(self, x: int, y: int) -> bool:
        root_x = self.find(x)
        root_y = self.find(y)
        if root_x == root_y:
            return False
        if self._rank[root_x] < self._rank[root_y]:
            self._parent[root_x] = root_y
        elif self._rank[root_x] > self._rank[root_y]:
            self._parent[root_y] = root_x
        else:
            self._parent[root_y] = root_x
            self._rank[root_x] += 1
        return True


@dataclass(frozen=True, slots=True)
class KruskalResult:
    total_weight: float
    mst_edges: list[tuple[int, int, float]]

    @property
    def totalWeight(self) -> float:
        return self.total_weight

    @property
    def mstEdges(self) -> list[tuple[int, int, float]]:
        return self.mst_edges


def kruskal_mst(
    num_nodes: int,
    edges: Sequence[tuple[int, int, float]],
) -> KruskalResult:
    """Kruskal minimum spanning tree (or forest for disconnected inputs)."""
    _validate_nodes(num_nodes, edges)
    sorted_edges = sorted(edges, key=lambda edge: edge[2])
    dsu = DisjointSetUnion(num_nodes)
    total_weight: float = 0
    mst_edges: list[tuple[int, int, float]] = []

    for u, v, weight in sorted_edges:
        if dsu.union(u, v):
            total_weight += weight
            mst_edges.append((u, v, weight))
            if len(mst_edges) == num_nodes - 1:
                break

    return KruskalResult(total_weight=total_weight, mst_edges=mst_edges)


bellmanFord = bellman_ford

kruskalMST = kruskal_mst
