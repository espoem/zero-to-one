"""Tests for BPlusTree (BPLUS_TREE_INSERT)."""

from hypothesis import given, settings
from hypothesis import strategies as st

from lib.bplus_tree import BPlusTree, InternalNode, LeafNode, Node


def _assert_tree_invariants(tree: BPlusTree[int, int], order: int) -> None:
    def walk(node: Node[int, int], is_root: bool) -> None:
        if isinstance(node, InternalNode):
            assert len(node.children) == len(node.keys) + 1
            assert len(node.keys) <= order - 1
            assert len(node.children) <= order
            assert node.keys == sorted(node.keys)
            for child in node.children:
                walk(child, False)
        else:
            assert len(node.keys) == len(node.values)
            assert len(node.keys) <= order - 1
            assert node.keys == sorted(node.keys)
            if not is_root:
                assert len(node.keys) >= 0

    walk(tree.root, True)

    leaves: list[LeafNode[int, int]] = []
    node = tree.root
    while isinstance(node, InternalNode):
        node = node.children[0]
    leaf: LeafNode[int, int] | None = node
    while leaf is not None:
        leaves.append(leaf)
        leaf = leaf.next
    for left, right in zip(leaves, leaves[1:], strict=False):
        if left.keys and right.keys:
            assert left.keys[-1] < right.keys[0]


def test_insert_update_lookup_and_range_scan() -> None:
    tree = BPlusTree[int, str](order=3)
    entries = [
        (10, "ten"),
        (20, "twenty"),
        (5, "five"),
        (15, "fifteen"),
        (25, "twenty-five"),
        (30, "thirty"),
    ]
    for key, value in entries:
        tree.insert(key, value)
    for key, value in entries:
        assert tree.get(key) == value
    assert tree.get(999) is None

    tree.insert(20, "TWENTY")
    assert tree.get(20) == "TWENTY"
    assert tree.range_scan(15, 25) == [
        (15, "fifteen"),
        (20, "TWENTY"),
        (25, "twenty-five"),
    ]
    assert tree.range_scan(26, 100) == [(30, "thirty")]
    assert tree.range_scan(31, 100) == []


def test_string_keys_and_order_validation() -> None:
    tree = BPlusTree[str, int](order=3)
    for index, key in enumerate(["delta", "alpha", "charlie", "bravo", "echo"]):
        tree.insert(key, index)
    assert tree.get("alpha") == 1
    assert tree.range_scan("b", "dz") == [
        ("bravo", 3),
        ("charlie", 2),
        ("delta", 0),
    ]

    try:
        BPlusTree[int, int](order=2)
    except ValueError as exc:
        assert "at least 3" in str(exc)
    else:
        raise AssertionError("expected ValueError for order < 3")


@settings(max_examples=80)
@given(
    keys=st.lists(st.integers(min_value=-100, max_value=100), min_size=0, max_size=80),
    order=st.integers(min_value=3, max_value=6),
    bounds=st.tuples(
        st.integers(min_value=-120, max_value=120),
        st.integers(min_value=-120, max_value=120),
    ),
)
def test_property_matches_sorted_map_oracle(
    keys: list[int], order: int, bounds: tuple[int, int]
) -> None:
    tree = BPlusTree[int, int](order=order)
    model: dict[int, int] = {}
    for key in keys:
        tree.insert(key, key * 2)
        model[key] = key * 2

    _assert_tree_invariants(tree, order)

    for probe in range(-120, 121):
        expected = model.get(probe)
        assert tree.get(probe) == expected

    expected_all = sorted(model.items())
    assert tree.range_scan(-1000, 1000) == expected_all

    start, end = bounds
    if start > end:
        start, end = end, start
    expected_range = [(key, value) for key, value in expected_all if start <= key <= end]
    assert tree.range_scan(start, end) == expected_range
