"""Tests for trees and heaps markers."""

import math
from collections.abc import Sequence

import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

from lib.trees_and_heaps import (
    FenwickTree,
    TreeNode,
    largest_k,
    merge_sorted,
    morris_in_order,
    morrisInOrder,
)


def _recursive_inorder(node: TreeNode[int] | None) -> list[int]:
    if node is None:
        return []
    return _recursive_inorder(node.left) + [node.val] + _recursive_inorder(node.right)


def _heap_tree(values: Sequence[int]) -> list[TreeNode[int]]:
    nodes = [TreeNode(value) for value in values]
    for i, node in enumerate(nodes):
        left = 2 * i + 1
        right = 2 * i + 2
        if left < len(nodes):
            node.left = nodes[left]
        if right < len(nodes):
            node.right = nodes[right]
    return nodes


def test_morris_in_order_deterministic_and_tree_restored() -> None:
    assert morrisInOrder is morris_in_order
    root = TreeNode(4)
    root.left = TreeNode(2)
    root.right = TreeNode(6)
    root.left.left = TreeNode(1)
    root.left.right = TreeNode(3)
    root.right.left = TreeNode(5)
    root.right.right = TreeNode(7)
    nodes = [root.left.left, root.left, root.left.right, root, root.right.left, root.right.right]
    before = [(node.left, node.right) for node in nodes]
    assert morris_in_order(root) == [1, 2, 3, 4, 5, 6, 7]
    assert [(node.left, node.right) for node in nodes] == before

    assert morris_in_order(None) == []
    assert morris_in_order(TreeNode(9)) == [9]

    left_chain = TreeNode(3)
    left_chain.left = TreeNode(2)
    left_chain.left.left = TreeNode(1)
    assert morris_in_order(left_chain) == [1, 2, 3]
    assert left_chain.left.right is None
    assert left_chain.left.left.right is None

    right_chain = TreeNode(1)
    right_chain.right = TreeNode(2)
    right_chain.right.right = TreeNode(3)
    assert morris_in_order(right_chain) == [1, 2, 3]


@settings(deadline=None, max_examples=100, database=None)
@given(st.lists(st.integers(min_value=-40, max_value=40), max_size=50))
def test_morris_in_order_property_matches_recursive_and_restores_threads(values: list[int]) -> None:
    nodes = _heap_tree(values)
    before = [(node.left, node.right) for node in nodes]
    expected = _recursive_inorder(nodes[0] if nodes else None)
    assert morris_in_order(nodes[0] if nodes else None) == expected
    assert [(node.left, node.right) for node in nodes] == before


def test_fenwick_tree_deterministic_queries_updates_and_aliases() -> None:
    bit = FenwickTree(6)
    initial = [1, 3, 5, 7, 9, 11]
    for i, value in enumerate(initial):
        bit.add(i, value)
    assert bit.size == 6
    assert bit.rangeSum(0, 2) == 9
    assert bit.range_sum(1, 4) == 24
    assert bit.rangeSum(0, 5) == 36
    assert bit.prefixSum(3) == 16
    assert bit.prefix_sum(3) == 16
    bit.add(2, 6)
    assert bit.range_sum(0, 2) == 15
    assert bit.range_sum(2, 2) == 11
    assert bit.range_sum(1, 4) == 30
    assert bit.prefix_sum(5) == 42
    bit.add(0, -1)
    assert bit.prefix_sum(0) == 0
    assert bit.range_sum(0, 0) == 0

    single = FenwickTree(1)
    single.add(0, 5)
    assert single.prefix_sum(0) == 5
    assert single.range_sum(0, 0) == 5
    assert single.prefix_sum(-1) == 0
    assert single.range_sum(0, -1) == 0


def test_fenwick_tree_rejects_invalid_indices_and_negative_size() -> None:
    with pytest.raises(ValueError):
        FenwickTree(-1)
    bit = FenwickTree(4)
    with pytest.raises(IndexError):
        bit.add(-1, 1)
    with pytest.raises(IndexError):
        bit.add(4, 1)
    with pytest.raises(IndexError):
        bit.prefix_sum(4)
    empty = FenwickTree(0)
    assert empty.size == 0
    assert empty.prefix_sum(-1) == 0
    with pytest.raises(IndexError):
        empty.add(0, 1)
    with pytest.raises(IndexError):
        empty.prefix_sum(0)


@settings(deadline=None, max_examples=80, database=None)
@given(
    st.lists(st.integers(min_value=-50, max_value=50), min_size=1, max_size=20),
    st.lists(
        st.tuples(
            st.integers(min_value=-100, max_value=100), st.integers(min_value=-20, max_value=20)
        ),
        max_size=30,
    ),
)
def test_fenwick_tree_property_matches_prefix_and_range_models(
    initial: list[int],
    updates: list[tuple[int, int]],
) -> None:
    n = len(initial)
    bit = FenwickTree(n)
    model = list(initial)
    for i, value in enumerate(model):
        bit.add(i, value)
    for raw_index, delta in updates:
        index = raw_index % n
        bit.add(index, delta)
        model[index] += delta
        running = 0
        for i, value in enumerate(model):
            running += value
            assert bit.prefix_sum(i) == running
    for left in range(n):
        for right in range(left, n):
            assert bit.range_sum(left, right) == sum(model[left : right + 1])
    assert math.isclose(bit.prefix_sum(n - 1), float(sum(model)))


@given(values=st.lists(st.integers(-20, 20)), k=st.integers(0, 12))
def test_largest_k_equals_the_sorted_prefix(values: list[int], k: int) -> None:
    assert largest_k(iter(values), k) == sorted(values, reverse=True)[:k]


def test_largest_k_refuses_a_negative_k() -> None:
    with pytest.raises(ValueError):
        largest_k([1], -1)


@given(st.lists(st.lists(st.integers(-20, 20)), max_size=6))
def test_merge_sorted_equals_sorting_everything(raw: list[list[int]]) -> None:
    expected = sorted(value for items in raw for value in items)
    assert merge_sorted([sorted(items) for items in raw]) == expected
