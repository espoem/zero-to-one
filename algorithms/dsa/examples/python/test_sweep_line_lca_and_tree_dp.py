"""Tests for sweep line lca and tree dp markers."""

import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

from lib.sweep_line_lca_and_tree_dp import (
    BinaryLifting,
    Interval,
    Tree,
    build_tree,
    buildTree,
    lca_climb,
    lcaClimb,
    swipe_max_overlap,
    swipeMaxOverlap,
)


def test_swipe_max_overlap_deterministic_half_open_boundaries() -> None:
    assert swipeMaxOverlap is swipe_max_overlap
    intervals = [
        Interval("a", 0, 2),
        Interval("b", 2, 4),
        Interval("c", 1, 3),
    ]
    assert swipe_max_overlap(intervals) == 2
    assert swipe_max_overlap([Interval("a", 0, 1), Interval("b", 1, 2)]) == 1
    assert swipe_max_overlap([Interval("a", 0, 10), Interval("b", 1, 5), Interval("c", 3, 9)]) == 3
    assert swipe_max_overlap([Interval("a", 0, 1), Interval("b", 5, 6)]) == 1
    assert swipe_max_overlap([]) == 0
    assert swipe_max_overlap([Interval("zero", 3, 3)]) == 0
    assert swipe_max_overlap([Interval("z", 1, 1), Interval("a", 1, 2)]) == 1
    assert swipe_max_overlap([Interval("a", -5, -1), Interval("b", -3, 0)]) == 2


@settings(deadline=None, max_examples=120, database=None)
@given(
    st.lists(
        st.tuples(st.integers(min_value=-5, max_value=10), st.integers(min_value=1, max_value=8)),
        max_size=12,
    )
)
def test_swipe_max_overlap_property_matches_point_brute_force(
    raw: list[tuple[int, int]],
) -> None:
    intervals = [Interval(str(i), start, start + length) for i, (start, length) in enumerate(raw)]
    coordinates = sorted({iv.start for iv in intervals} | {iv.end for iv in intervals})
    expected = max(
        (sum(1 for iv in intervals if iv.start <= x < iv.end) for x in coordinates),
        default=0,
    )
    assert swipe_max_overlap(intervals) == expected


def _is_ancestor(tree: Tree, ancestor: int, node: int) -> bool:
    cur = node
    while True:
        if cur == ancestor:
            return True
        if cur == 0:
            return False
        cur = tree.parent[cur]


def test_binary_lifting_deterministic_and_tree_helpers() -> None:
    assert buildTree is build_tree
    assert lcaClimb is lca_climb
    parent = [0, 0, 0, 1, 1, 2, 3]
    tree = build_tree(len(parent), parent)
    assert tree.parent == parent
    assert tree.depth == [0, 1, 1, 2, 2, 2, 3]
    assert tree.children == [[1, 2], [3, 4], [5], [6], [], [], []]
    lifting = BinaryLifting(tree)
    assert lifting.lca(3, 4) == 1
    assert lifting.lca(5, 6) == 0
    assert lifting.lca(3, 6) == 3
    assert lifting.lca(4, 4) == 4
    assert lifting.lca(0, 5) == 0
    for u in range(len(parent)):
        for v in range(len(parent)):
            assert lifting.lca(u, v) == lca_climb(tree, u, v)

    single = build_tree(1, [0])
    assert BinaryLifting(single).lca(0, 0) == 0

    skew_parent = [0] + list(range(99))
    skew = build_tree(100, skew_parent)
    skew_lifting = BinaryLifting(skew)
    assert skew_lifting.lca(99, 50) == 50
    assert skew_lifting.lca(99, 99) == 99
    assert skew_lifting.lca(37, 98) == 37


def test_build_tree_rejects_invalid_parent_arrays() -> None:
    with pytest.raises(ValueError):
        build_tree(-1, [])
    with pytest.raises(ValueError):
        build_tree(3, [0, 0])
    with pytest.raises(ValueError):
        build_tree(3, [0, 1, 2])
    with pytest.raises(ValueError):
        build_tree(3, [0, -1, 0])


@settings(deadline=None, max_examples=70, database=None)
@given(
    st.integers(min_value=1, max_value=25),
    st.lists(st.integers(min_value=0, max_value=24), min_size=25, max_size=25),
)
def test_binary_lifting_property_matches_climbing_and_ancestor_invariant(
    n: int,
    raw_parents: list[int],
) -> None:
    parent = [0] * n
    for v in range(1, n):
        parent[v] = raw_parents[v] % v
    tree = build_tree(n, parent)
    lifting = BinaryLifting(tree)
    for u in range(n):
        for v in range(n):
            actual = lifting.lca(u, v)
            expected = lca_climb(tree, u, v)
            assert actual == expected
            assert _is_ancestor(tree, actual, u)
            assert _is_ancestor(tree, actual, v)
            assert tree.depth[actual] <= tree.depth[u]
            assert tree.depth[actual] <= tree.depth[v]
