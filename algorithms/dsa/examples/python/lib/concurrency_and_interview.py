"""Module 14: concurrency and interview execution Python equivalents.

Mirrors ``TreiberStack`` and ``hasWaitCycle`` from
``examples/lib/concurrency-and-interview.ts``.
"""

from collections.abc import Sequence
from dataclasses import dataclass


@dataclass(slots=True)
class _StackNode[T]:
    value: T
    next: _StackNode[T] | None = None


class TreiberStack[T]:
    """LIFO stack modelled with Treiber's compare-and-swap retry loop.

    Python-specific semantics: CPython holds the GIL for the validation and
    assignment below, so in this single-threaded model the CAS comparison
    succeeds on the first attempt and the retry loop is never exercised. The
    loop and node-pointer validation are kept faithful to the TypeScript
    reference so a future free-threaded or atomics-backed runtime can lift the
    same structure; real concurrent use would need a lock, hardware atomics
    (e.g. ``ctypes``/C extension), or the free-threaded build's atomic
    primitives plus ABA protection. ``None`` is the empty sentinel, matching
    the TypeScript ``null`` return value.
    """

    def __init__(self) -> None:
        self._top: _StackNode[T] | None = None
        self._op_count = 0

    def push(self, value: T) -> None:
        new_node: _StackNode[T] = _StackNode(value, None)
        while True:
            old_top = self._top
            new_node.next = old_top
            self._op_count += 1
            if self._top is old_top:
                self._top = new_node
                return

    def pop(self) -> T | None:
        while True:
            old_top = self._top
            self._op_count += 1
            if old_top is None:
                return None
            next_node = old_top.next
            if self._top is old_top:
                self._top = next_node
                return old_top.value

    def is_empty(self) -> bool:
        return self._top is None


def has_wait_cycle(edges: Sequence[tuple[str, str]]) -> bool:
    """Return whether the directed wait-for graph contains a cycle."""
    adjacency: dict[str, list[str]] = {}
    for from_node, to_node in edges:
        adjacency.setdefault(from_node, []).append(to_node)

    visiting: set[str] = set()
    visited: set[str] = set()

    def visit(node: str) -> bool:
        if node in visiting:
            return True
        if node in visited:
            return False
        visiting.add(node)
        neighbors = adjacency.get(node)
        if neighbors is not None:
            for next_node in neighbors:
                if visit(next_node):
                    return True
        visiting.remove(node)
        visited.add(node)
        return False

    for node in adjacency:
        if visit(node):
            return True
    return False
