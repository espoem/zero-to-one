"""Tests for graph traversals markers."""

import math

import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

from lib.graph_traversals import (
    tarjan_scc,
    tarjanSCC,
    topological_sort_kahn,
    topologicalSortKahn,
    zero_one_bfs,
    zeroOneBFS,
)
from lib.shortest_paths_and_mst import bellman_ford


def _has_directed_cycle(num_nodes: int, edges: list[tuple[int, int]]) -> bool:
    adjacency: list[list[int]] = [[] for _ in range(num_nodes)]
    for u, v in edges:
        adjacency[u].append(v)
    state = [0] * num_nodes

    def visit(u: int) -> bool:
        state[u] = 1
        for v in adjacency[u]:
            if state[v] == 1:
                return True
            if state[v] == 0 and visit(v):
                return True
        state[u] = 2
        return False

    for node in range(num_nodes):
        if state[node] == 0 and visit(node):
            return True
    return False


def test_topological_sort_kahn_deterministic_dag_and_cycle_detection() -> None:
    assert topologicalSortKahn is topological_sort_kahn
    dag_edges = [(0, 1), (0, 2), (1, 3), (2, 3)]
    order = topological_sort_kahn(4, dag_edges)
    assert order == [0, 1, 2, 3]
    assert topological_sort_kahn(3, [(0, 1), (1, 2), (2, 0)]) is None
    assert topological_sort_kahn(2, [(0, 0)]) is None
    assert topological_sort_kahn(3, [(0, 0), (0, 1), (1, 2)]) is None
    assert topological_sort_kahn(0, []) == []
    assert topological_sort_kahn(3, []) == [0, 1, 2]
    # Parallel edges still decrement in-degree correctly and preserve a valid order.
    assert topological_sort_kahn(2, [(0, 1), (0, 1)]) == [0, 1]
    with pytest.raises(IndexError):
        topological_sort_kahn(3, [(0, 3)])
    with pytest.raises(IndexError):
        topological_sort_kahn(3, [(-1, 0)])


@settings(deadline=None, max_examples=110, database=None)
@given(
    st.integers(min_value=1, max_value=8),
    st.lists(
        st.tuples(st.integers(min_value=0, max_value=7), st.integers(min_value=0, max_value=7)),
        max_size=14,
    ),
)
def test_topological_sort_property_respects_edges_or_rejects_cycles(
    n: int,
    raw_edges: list[tuple[int, int]],
) -> None:
    edges = [(u % n, v % n) for u, v in raw_edges]
    cyclic = _has_directed_cycle(n, edges)
    order = topological_sort_kahn(n, edges)
    if cyclic:
        assert order is None
        return
    assert order is not None
    assert len(order) == n
    assert len(set(order)) == n
    position = {node: i for i, node in enumerate(order)}
    for u, v in edges:
        assert position[u] < position[v]


def _brute_sccs(num_nodes: int, edges: list[tuple[int, int]]) -> list[list[int]]:
    adjacency: list[list[int]] = [[] for _ in range(num_nodes)]
    for u, v in edges:
        adjacency[u].append(v)
    reach = [[False] * num_nodes for _ in range(num_nodes)]
    for start in range(num_nodes):
        stack = [start]
        reach[start][start] = True
        while stack:
            u = stack.pop()
            for v in adjacency[u]:
                if not reach[start][v]:
                    reach[start][v] = True
                    stack.append(v)
    remaining = set(range(num_nodes))
    components: list[list[int]] = []
    while remaining:
        u = min(remaining)
        component = sorted(v for v in remaining if reach[u][v] and reach[v][u])
        components.append(component)
        remaining.difference_update(component)
    components.sort(key=lambda component: component[0])
    return components


def test_tarjan_scc_deterministic_examples_and_deep_chain() -> None:
    assert tarjanSCC is tarjan_scc
    edges = [(0, 1), (1, 2), (2, 0), (2, 3), (3, 4), (4, 3)]
    assert tarjan_scc(5, edges) == [[0, 1, 2], [3, 4]]
    assert tarjan_scc(0, []) == []
    assert tarjan_scc(1, []) == [[0]]
    assert tarjan_scc(1, [(0, 0)]) == [[0]]
    assert tarjan_scc(3, [(0, 1), (1, 2)]) == [[0], [1], [2]]
    assert tarjan_scc(4, [(0, 1), (1, 0), (0, 2), (2, 3), (3, 2)]) == [[0, 1], [2, 3]]
    # Cross edge into an already-emitted SCC must not merge or swallow components.
    assert tarjan_scc(3, [(0, 1), (1, 0), (2, 0)]) == [[0, 1], [2]]
    assert tarjan_scc(5, [(0, 1), (1, 0), (0, 2), (2, 3), (3, 4), (4, 3)]) == [
        [0, 1],
        [2],
        [3, 4],
    ]
    with pytest.raises(IndexError):
        tarjan_scc(2, [(0, 2)])

    chain_nodes = 1500
    chain_edges = [(i, i + 1) for i in range(chain_nodes - 1)]
    chain = tarjan_scc(chain_nodes, chain_edges)
    assert len(chain) == chain_nodes
    assert chain[0] == [0]
    assert chain[-1] == [chain_nodes - 1]


@settings(deadline=None, max_examples=100, database=None)
@given(
    st.integers(min_value=1, max_value=8),
    st.lists(
        st.tuples(st.integers(min_value=0, max_value=7), st.integers(min_value=0, max_value=7)),
        max_size=16,
    ),
)
def test_tarjan_scc_property_matches_reachability_equivalence_classes(
    n: int,
    raw_edges: list[tuple[int, int]],
) -> None:
    edges = [(u % n, v % n) for u, v in raw_edges]
    actual = tarjan_scc(n, edges)
    assert actual == _brute_sccs(n, edges)
    assert all(component == sorted(component) for component in actual)
    assert sorted(node for component in actual for node in component) == list(range(n))


def test_zero_one_bfs_deterministic_stale_entry_and_validation() -> None:
    assert zeroOneBFS is zero_one_bfs
    edges = [(0, 1, 1), (1, 2, 0), (0, 3, 0), (3, 2, 1)]
    assert zero_one_bfs(4, edges, 0) == [0, 1, 1, 0]

    stale_edges = [(0, 1, 1), (0, 2, 0), (2, 1, 0)]
    assert zero_one_bfs(3, stale_edges, 0) == [0, 0, 0]

    unreachable = zero_one_bfs(4, [(0, 1, 0), (2, 3, 1)], 0)
    assert unreachable == [0, 0, math.inf, math.inf]

    assert zero_one_bfs(1, [], 0) == [0]
    assert zero_one_bfs(2, [(0, 0, 0), (0, 1, 1)], 0) == [0, 1]
    assert zero_one_bfs(3, [(0, 1, 1), (0, 2, 1), (2, 1, 0)], 0) == [0, 1, 1]
    assert zero_one_bfs(3, [(0, 1, 1), (1, 2, 1)], 1) == [math.inf, 0, 1]

    with pytest.raises(ValueError, match="0-1 BFS"):
        zero_one_bfs(2, [(0, 1, 2)], 0)
    with pytest.raises(ValueError, match="0-1 BFS"):
        zero_one_bfs(2, [(0, 1, -1)], 0)
    with pytest.raises(IndexError):
        zero_one_bfs(2, [], 2)
    with pytest.raises(IndexError):
        zero_one_bfs(2, [(0, 2, 0)], 0)


@settings(deadline=None, max_examples=110, database=None)
@given(
    st.integers(min_value=1, max_value=7),
    st.integers(min_value=0, max_value=6),
    st.lists(
        st.tuples(
            st.integers(min_value=0, max_value=6),
            st.integers(min_value=0, max_value=6),
            st.sampled_from([0, 1]),
        ),
        max_size=16,
    ),
)
def test_zero_one_bfs_property_matches_bellman_ford(
    n: int,
    source_raw: int,
    raw_edges: list[tuple[int, int, int]],
) -> None:
    source = source_raw % n
    edges = [(u % n, v % n, w) for u, v, w in raw_edges]
    expected = bellman_ford(n, edges, source).dist
    assert zero_one_bfs(n, edges, source) == expected
