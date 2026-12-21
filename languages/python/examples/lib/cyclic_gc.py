"""Trial-deletion cycle detection used by CPython's cyclic GC for Module 08."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class GCNode:
    """A tracked container; ``refcount`` counts all references (external + internal)."""

    refcount: int
    children: tuple[int, ...]


def trial_deletion_garbage(nodes: dict[int, GCNode]) -> list[int]:
    """Return sorted ids of unreachable objects in the tracked subgraph."""
    gc_refs = {node_id: node.refcount for node_id, node in nodes.items()}
    for node in nodes.values():
        for child in node.children:
            if child in gc_refs:
                gc_refs[child] -= 1

    reachable: set[int] = set()
    stack = [node_id for node_id, refs in gc_refs.items() if refs > 0]
    while stack:
        current = stack.pop()
        if current in reachable or current not in nodes:
            continue
        reachable.add(current)
        stack.extend(nodes[current].children)

    return sorted(node_id for node_id in nodes if node_id not in reachable)
