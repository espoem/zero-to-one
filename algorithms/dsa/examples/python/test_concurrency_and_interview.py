"""Tests for Module 14 Python equivalents."""

from hypothesis import given, settings
from hypothesis import strategies as st

from lib.concurrency_and_interview import TreiberStack, has_wait_cycle


def test_treiber_stack_lifo_deterministic() -> None:
    stack: TreiberStack[int] = TreiberStack()
    assert stack.is_empty() is True
    assert stack.pop() is None

    stack.push(10)
    stack.push(20)
    stack.push(30)
    assert stack.is_empty() is False
    assert stack.pop() == 30
    assert stack.pop() == 20
    assert stack.pop() == 10
    assert stack.pop() is None
    assert stack.is_empty() is True


@given(
    st.lists(
        st.tuples(
            st.sampled_from(["push", "pop"]),
            st.integers(min_value=-100, max_value=100),
        ),
        max_size=200,
    )
)
@settings(max_examples=100, derandomize=True)
def test_treiber_stack_matches_list_oracle_property(
    operations: list[tuple[str, int]],
) -> None:
    stack: TreiberStack[int] = TreiberStack()
    oracle: list[int] = []
    for op, value in operations:
        if op == "push":
            stack.push(value)
            oracle.append(value)
        else:
            expected = oracle.pop() if oracle else None
            assert stack.pop() == expected
        assert stack.is_empty() == (len(oracle) == 0)


def test_has_wait_cycle_deterministic() -> None:
    assert has_wait_cycle([("T1", "T2"), ("T2", "T1")]) is True
    assert has_wait_cycle([("T1", "T2"), ("T2", "T3")]) is False
    assert has_wait_cycle([("T1", "T2"), ("T2", "T3"), ("T3", "T1")]) is True
    assert has_wait_cycle([]) is False
    assert has_wait_cycle([("T1", "T1")]) is True
    assert has_wait_cycle([("T1", "T2"), ("T1", "T2")]) is False
    assert has_wait_cycle([("T1", "T2"), ("T2", "T3"), ("T4", "T5"), ("T5", "T4")]) is True


def _kahn_has_cycle(edges: list[tuple[str, str]]) -> bool:
    adjacency: dict[str, list[str]] = {}
    nodes: set[str] = set()
    indegree: dict[str, int] = {}
    for source, target in edges:
        adjacency.setdefault(source, []).append(target)
        nodes.add(source)
        nodes.add(target)
        indegree[target] = indegree.get(target, 0) + 1
    queue = [node for node in nodes if indegree.get(node, 0) == 0]
    visited = 0
    while queue:
        node = queue.pop()
        visited += 1
        for next_node in adjacency.get(node, []):
            indegree[next_node] -= 1
            if indegree[next_node] == 0:
                queue.append(next_node)
    return visited != len(nodes)


@given(
    st.lists(
        st.tuples(
            st.sampled_from(["T1", "T2", "T3", "T4"]),
            st.sampled_from(["T1", "T2", "T3", "T4"]),
        ),
        max_size=12,
    )
)
@settings(max_examples=100, derandomize=True)
def test_has_wait_cycle_matches_kahn_property(edges: list[tuple[str, str]]) -> None:
    assert has_wait_cycle(edges) == _kahn_has_cycle(edges)
