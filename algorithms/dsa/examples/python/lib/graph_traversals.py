"""Modules 07-08 markers: topological sort, Tarjan SCC, 0-1 BFS, Dijkstra,
Bellman-Ford, and Kruskal MST."""

import math
from collections import deque
from collections.abc import Sequence

from lib.queues_and_min_stack import HeadIndexQueue


def _validate_nodes(num_nodes: int, edges: Sequence[tuple[float, ...]]) -> None:
    if num_nodes < 0:
        raise ValueError("num_nodes must be non-negative")
    for edge in edges:
        u, v = edge[0], edge[1]
        if not 0 <= u < num_nodes or not 0 <= v < num_nodes:
            raise IndexError(f"edge ({u}, {v}) out of range for {num_nodes} nodes")


def _validate_source(num_nodes: int, source: int) -> None:
    if not 0 <= source < num_nodes:
        raise IndexError(f"source {source} out of range for {num_nodes} nodes")


def topological_sort_kahn(
    num_nodes: int,
    edges: Sequence[tuple[int, int]],
) -> list[int] | None:
    """Return a topological order, or None when the directed graph has a cycle."""
    _validate_nodes(num_nodes, edges)
    adjacency: list[list[int]] = [[] for _ in range(num_nodes)]
    in_degree = [0] * num_nodes
    for u, v in edges:
        adjacency[u].append(v)
        in_degree[v] += 1

    queue = HeadIndexQueue[int]()
    for node in range(num_nodes):
        if in_degree[node] == 0:
            queue.enqueue(node)

    order: list[int] = []
    while queue.length > 0:
        current = queue.dequeue()
        assert current is not None
        order.append(current)
        for v in adjacency[current]:
            in_degree[v] -= 1
            if in_degree[v] == 0:
                queue.enqueue(v)

    return order if len(order) == num_nodes else None


def tarjan_scc(num_nodes: int, edges: Sequence[tuple[int, int]]) -> list[list[int]]:
    """Tarjan's single-pass strongly connected components, iterative.

    Each component is sorted ascending and components are sorted by their
    smallest member, matching the TypeScript baseline.
    """
    _validate_nodes(num_nodes, edges)
    adjacency: list[list[int]] = [[] for _ in range(num_nodes)]
    for u, v in edges:
        adjacency[u].append(v)

    discovery = [-1] * num_nodes
    low = [0] * num_nodes
    on_stack = [False] * num_nodes
    stack: list[int] = []
    sccs: list[list[int]] = []
    time = 0

    for start in range(num_nodes):
        if discovery[start] != -1:
            continue
        discovery[start] = low[start] = time
        time += 1
        stack.append(start)
        on_stack[start] = True
        # Frame: [node, index of next adjacency entry to process]
        frames: list[list[int]] = [[start, 0]]
        while frames:
            frame = frames[-1]
            u = frame[0]
            next_index = frame[1]
            if next_index < len(adjacency[u]):
                v = adjacency[u][next_index]
                frame[1] += 1
                if discovery[v] == -1:
                    discovery[v] = low[v] = time
                    time += 1
                    stack.append(v)
                    on_stack[v] = True
                    frames.append([v, 0])
                elif on_stack[v]:
                    low[u] = min(low[u], discovery[v])
            else:
                frames.pop()
                if low[u] == discovery[u]:
                    component: list[int] = []
                    while True:
                        w = stack.pop()
                        on_stack[w] = False
                        component.append(w)
                        if w == u:
                            break
                    component.sort()
                    sccs.append(component)
                if frames:
                    parent = frames[-1][0]
                    low[parent] = min(low[parent], low[u])

    sccs.sort(key=lambda component: component[0])
    return sccs


def zero_one_bfs(
    num_nodes: int,
    edges: Sequence[tuple[int, int, int]],
    source: int,
) -> list[float]:
    """Single-source shortest paths on a directed graph with weights in {0, 1}."""
    _validate_nodes(num_nodes, edges)
    _validate_source(num_nodes, source)
    adjacency: list[list[tuple[int, int]]] = [[] for _ in range(num_nodes)]
    for u, v, weight in edges:
        if weight not in (0, 1):
            raise ValueError(f"0-1 BFS requires edge weights in {{0, 1}}, got {weight}")
        adjacency[u].append((v, weight))

    dist: list[float] = [math.inf] * num_nodes
    dist[source] = 0
    dq: deque[tuple[int, float]] = deque([(source, 0)])
    while dq:
        u, d = dq.popleft()
        if d != dist[u]:
            continue
        for v, weight in adjacency[u]:
            candidate = d + weight
            if candidate < dist[v]:
                dist[v] = candidate
                if weight == 0:
                    dq.appendleft((v, dist[v]))
                else:
                    dq.append((v, dist[v]))
    return dist


topologicalSortKahn = topological_sort_kahn

tarjanSCC = tarjan_scc

zeroOneBFS = zero_one_bfs
