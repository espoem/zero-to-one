"""Tests for shortest paths and mst markers."""

import math

import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

from lib.shortest_paths_and_mst import (
    BellmanFordResult,
    DisjointSetUnion,
    KruskalResult,
    bellman_ford,
    bellmanFord,
    dijkstra,
    kruskal_mst,
    kruskalMST,
)


def test_dijkstra_deterministic_edges_negative_rejection_and_validation() -> None:
    edges = [(0, 1, 4), (1, 2, 1), (0, 3, 2), (3, 1, 1)]
    snapshot = list(edges)
    assert dijkstra(4, edges, 0) == [0, 3, 4, 2]
    assert edges == snapshot
    assert dijkstra(3, [(0, 1, 5), (0, 1, 2), (1, 2, 0)], 0) == [0, 2, 2]
    assert dijkstra(4, [(0, 1, 1)], 0) == [0, 1, math.inf, math.inf]
    assert dijkstra(1, [], 0) == [0]
    assert dijkstra(3, [(0, 1, 2), (1, 2, 3)], 2) == [math.inf, math.inf, 0]
    with pytest.raises(ValueError, match="non-negative"):
        dijkstra(2, [(0, 1, -1)], 0)
    with pytest.raises(IndexError):
        dijkstra(2, [], 2)
    with pytest.raises(IndexError):
        dijkstra(2, [(0, 2, 1)], 0)


@settings(deadline=None, max_examples=110, database=None)
@given(
    st.integers(min_value=1, max_value=7),
    st.integers(min_value=0, max_value=6),
    st.lists(
        st.tuples(
            st.integers(min_value=0, max_value=6),
            st.integers(min_value=0, max_value=6),
            st.integers(min_value=0, max_value=12),
        ),
        max_size=18,
    ),
)
def test_dijkstra_property_matches_bellman_ford_on_nonnegative_graphs(
    n: int,
    source_raw: int,
    raw_edges: list[tuple[int, int, int]],
) -> None:
    source = source_raw % n
    edges = [(u % n, v % n, w) for u, v, w in raw_edges]
    assert dijkstra(n, edges, source) == bellman_ford(n, edges, source).dist


def _floyd_oracle(
    num_nodes: int,
    edges: list[tuple[int, int, int]],
    source: int,
) -> tuple[list[float], bool]:
    inf = math.inf
    dist = [[inf] * num_nodes for _ in range(num_nodes)]
    for i in range(num_nodes):
        dist[i][i] = 0
    for u, v, w in edges:
        if w < dist[u][v]:
            dist[u][v] = w
    for k in range(num_nodes):
        for i in range(num_nodes):
            if dist[i][k] == inf:
                continue
            for j in range(num_nodes):
                if dist[k][j] == inf:
                    continue
                candidate = dist[i][k] + dist[k][j]
                if candidate < dist[i][j]:
                    dist[i][j] = candidate
    has_negative_cycle = any(dist[source][k] < inf and dist[k][k] < 0 for k in range(num_nodes))
    return dist[source], has_negative_cycle


def test_bellman_ford_deterministic_negative_edges_cycles_and_unreachable_cycle() -> None:
    assert bellmanFord is bellman_ford
    no_cycle = bellman_ford(3, [(0, 1, 4), (0, 2, 5), (1, 2, -2)], 0)
    assert isinstance(no_cycle, BellmanFordResult)
    assert no_cycle.dist == [0, 4, 2]
    assert no_cycle.has_negative_cycle is False
    assert no_cycle.hasNegativeCycle is False

    negative_cycle = bellman_ford(4, [(0, 1, 5), (1, 2, 1), (2, 3, -3), (3, 1, 1)], 0)
    assert negative_cycle.has_negative_cycle is True
    assert negative_cycle.hasNegativeCycle is True

    # Unreachable negative cycle: single-source Bellman-Ford does not see it.
    unreachable_cycle = bellman_ford(
        4,
        [(0, 3, 1), (1, 2, 1), (2, 1, -3), (2, 3, 0)],
        0,
    )
    assert unreachable_cycle.has_negative_cycle is False
    assert unreachable_cycle.dist[0] == 0
    assert unreachable_cycle.dist[3] == 1
    assert unreachable_cycle.dist[1] == math.inf

    assert bellman_ford(3, [], 1).dist == [math.inf, 0, math.inf]
    assert bellman_ford(1, [], 0) == BellmanFordResult([0], False)
    self_loop = bellman_ford(1, [(0, 0, -1)], 0)
    assert self_loop.has_negative_cycle is True

    with pytest.raises(IndexError):
        bellman_ford(2, [], 2)
    with pytest.raises(IndexError):
        bellman_ford(2, [(0, 2, 1)], 0)


@settings(deadline=None, max_examples=80, database=None)
@given(
    st.integers(min_value=1, max_value=6),
    st.integers(min_value=0, max_value=5),
    st.lists(
        st.tuples(
            st.integers(min_value=0, max_value=5),
            st.integers(min_value=0, max_value=5),
            st.integers(min_value=-5, max_value=8),
        ),
        max_size=12,
    ),
)
def test_bellman_ford_property_matches_floyd_warshall_oracle(
    n: int,
    source_raw: int,
    raw_edges: list[tuple[int, int, int]],
) -> None:
    source = source_raw % n
    edges = [(u % n, v % n, w) for u, v, w in raw_edges]
    expected_dist, expected_negative_cycle = _floyd_oracle(n, edges, source)
    actual = bellman_ford(n, edges, source)
    assert actual.has_negative_cycle is expected_negative_cycle
    if not expected_negative_cycle:
        assert actual.dist == expected_dist


def _prim_total_weight(num_nodes: int, edges: list[tuple[int, int, int]]) -> float:
    adjacency: list[list[tuple[int, int]]] = [[] for _ in range(num_nodes)]
    for u, v, weight in edges:
        adjacency[u].append((v, weight))
        adjacency[v].append((u, weight))
    best = [math.inf] * num_nodes
    used = [False] * num_nodes
    best[0] = 0
    total: float = 0
    for _ in range(num_nodes):
        chosen = -1
        for i in range(num_nodes):
            if not used[i] and (chosen == -1 or best[i] < best[chosen]):
                chosen = i
        used[chosen] = True
        total += best[chosen]
        for v, weight in adjacency[chosen]:
            if not used[v] and weight < best[v]:
                best[v] = weight
    return total


def test_kruskal_mst_deterministic_examples_forest_and_validation() -> None:
    assert kruskalMST is kruskal_mst
    edges = [(0, 1, 1), (1, 2, 2), (2, 3, 3), (0, 3, 4), (0, 2, 5)]
    snapshot = list(edges)
    result = kruskal_mst(4, edges)
    assert isinstance(result, KruskalResult)
    assert result.total_weight == 6
    assert result.totalWeight == 6
    assert len(result.mst_edges) == 3
    assert result.mstEdges == result.mst_edges
    assert edges == snapshot

    # Disconnected input yields a minimum spanning forest with fewer than V - 1 edges.
    forest = kruskal_mst(4, [(0, 1, 1), (2, 3, 2)])
    assert forest.total_weight == 3
    assert len(forest.mst_edges) == 2

    assert kruskal_mst(1, []) == KruskalResult(0, [])
    assert kruskal_mst(2, [(0, 0, -5)]) == KruskalResult(0, [])
    negative = kruskal_mst(3, [(0, 1, -2), (1, 2, -1), (0, 2, 5)])
    assert negative.total_weight == -3
    assert len(negative.mst_edges) == 2

    with pytest.raises(IndexError):
        kruskal_mst(2, [(0, 2, 1)])


@settings(deadline=None, max_examples=70, database=None)
@given(
    st.integers(min_value=2, max_value=7),
    st.lists(
        st.tuples(
            st.integers(min_value=0, max_value=20),
            st.integers(min_value=0, max_value=20),
            st.integers(min_value=0, max_value=20),
        ),
        min_size=12,
        max_size=12,
    ),
)
def test_kruskal_mst_property_matches_prim_and_cut_lightness(
    n: int,
    raw: list[tuple[int, int, int]],
) -> None:
    edges: list[tuple[int, int, int]] = []
    for v in range(1, n):
        parent = raw[v - 1][0] % v
        weight = (raw[v - 1][2] % 20) + 1
        edges.append((parent, v, weight))
    for k in range(n - 1, len(raw)):
        a, b, weight_raw = raw[k]
        edges.append((a % n, b % n, (weight_raw % 20) + 1))

    result = kruskal_mst(n, edges)
    assert result.total_weight == _prim_total_weight(n, edges)
    assert len(result.mst_edges) == n - 1
    assert sum(weight for _, _, weight in result.mst_edges) == result.total_weight

    for cut_index in range(len(result.mst_edges)):
        cut_u, cut_v, cut_weight = result.mst_edges[cut_index]
        adjacency: list[list[int]] = [[] for _ in range(n)]
        for i, (a, b, _) in enumerate(result.mst_edges):
            if i == cut_index:
                continue
            adjacency[a].append(b)
            adjacency[b].append(a)
        reachable = [False] * n
        stack = [cut_u]
        reachable[cut_u] = True
        while stack:
            u = stack.pop()
            for v in adjacency[u]:
                if not reachable[v]:
                    reachable[v] = True
                    stack.append(v)
        assert not reachable[cut_v]
        lightest = min(weight for a, b, weight in edges if reachable[a] != reachable[b])
        assert lightest == cut_weight


def test_disjoint_set_union_union_by_rank_path_compression_and_validation() -> None:
    dsu = DisjointSetUnion(5)
    assert dsu.union(0, 1)
    assert dsu.union(2, 3)
    assert not dsu.union(1, 0)
    assert dsu.find(0) == dsu.find(1)
    assert dsu.find(2) != dsu.find(0)
    assert dsu.union(3, 4)
    assert dsu.find(4) == dsu.find(2)
    assert dsu.find(4) == dsu.find(3)
    with pytest.raises(IndexError):
        dsu.find(-1)
    with pytest.raises(IndexError):
        dsu.union(0, 5)
    with pytest.raises(ValueError):
        DisjointSetUnion(-1)


@settings(deadline=None, max_examples=90, database=None)
@given(
    st.integers(min_value=1, max_value=8),
    st.lists(
        st.tuples(st.integers(min_value=0, max_value=7), st.integers(min_value=0, max_value=7)),
        max_size=20,
    ),
)
def test_disjoint_set_union_property_matches_partition_model(
    n: int,
    raw_unions: list[tuple[int, int]],
) -> None:
    dsu = DisjointSetUnion(n)
    model = [{i} for i in range(n)]
    for raw_x, raw_y in raw_unions:
        x = raw_x % n
        y = raw_y % n
        set_x = next(group for group in model if x in group)
        set_y = next(group for group in model if y in group)
        expected = set_x is not set_y
        assert dsu.union(x, y) is expected
        if expected:
            set_x.update(set_y)
            model.remove(set_y)
    for i in range(n):
        for j in range(n):
            same_model = any(i in group and j in group for group in model)
            assert (dsu.find(i) == dsu.find(j)) is same_model
