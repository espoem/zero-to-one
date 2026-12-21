"""Tests for linear structures deep markers."""

from collections.abc import Sequence

from hypothesis import given, settings
from hypothesis import strategies as st

from lib.linear_structures_deep import (
    ListNode,
    popcount_swar,
    popcountSwar,
    reverse_list,
    reverseList,
)


def _build_nodes(values: Sequence[int]) -> list[ListNode[int]]:
    nodes = [ListNode(value) for value in values]
    for i in range(len(nodes) - 1):
        nodes[i].next = nodes[i + 1]
    return nodes


def _list_values(head: ListNode[int] | None) -> list[int]:
    result: list[int] = []
    curr = head
    while curr is not None:
        result.append(curr.val)
        curr = curr.next
    return result


def test_reverse_list_deterministic_edges_and_invariant_callback() -> None:
    nodes = _build_nodes([10, 20, 30, 40])
    original_head = nodes[0]
    seen_checks = 0

    def check(prev: ListNode[int] | None, curr: ListNode[int] | None) -> None:
        nonlocal seen_checks
        assert curr is nodes[seen_checks]
        expected_prev = None if seen_checks == 0 else nodes[seen_checks - 1]
        assert prev is expected_prev
        cursor: ListNode[int] | None = prev
        for i in range(seen_checks - 1, -1, -1):
            assert cursor is nodes[i]
            assert cursor is not None
            cursor = cursor.next
        assert cursor is None
        seen_checks += 1

    new_head = reverse_list(original_head, check)
    assert seen_checks == 4
    assert _list_values(new_head) == [40, 30, 20, 10]
    # Negative boundary: the old head is now the tail and no longer references its successor.
    assert original_head.next is None
    assert reverse_list(None) is None
    assert reverseList is reverse_list
    single = ListNode(7)
    assert _list_values(reverse_list(single)) == [7]
    assert reverse_list(None, lambda _prev, _curr: None) is None


def test_reverse_list_negative_empty_callback_never_invoked() -> None:
    calls = 0

    def check(_prev: ListNode[int] | None, _curr: ListNode[int] | None) -> None:
        nonlocal calls
        calls += 1

    assert reverse_list(None, check) is None
    assert calls == 0


@settings(deadline=None, max_examples=80, database=None)
@given(st.lists(st.integers(min_value=-40, max_value=40), max_size=60))
def test_reverse_list_property_invariant_and_reversal(values: list[int]) -> None:
    nodes = _build_nodes(values)
    iterations = 0

    def check(prev: ListNode[int] | None, curr: ListNode[int] | None) -> None:
        nonlocal iterations
        assert curr is nodes[iterations]
        expected_prev = None if iterations == 0 else nodes[iterations - 1]
        assert prev is expected_prev
        cursor = prev
        for i in range(iterations - 1, -1, -1):
            assert cursor is nodes[i]
            cursor = cursor.next
        assert cursor is None
        iterations += 1

    result = reverse_list(nodes[0] if nodes else None, check)
    assert iterations == len(values)
    assert _list_values(result) == list(reversed(values))


def test_popcount_swar_deterministic_edges_and_uint32_coercion() -> None:
    assert popcountSwar is popcount_swar
    assert popcount_swar(0) == 0
    assert popcount_swar(1) == 1
    assert popcount_swar(7) == 3
    assert popcount_swar(0x55555555) == 16
    assert popcount_swar(0xAAAAAAAA) == 16
    assert popcount_swar(0x80000000) == 1
    assert popcount_swar(0xFFFFFFFF) == 32
    assert popcount_swar(-1) == 32
    assert popcount_swar(-2) == 31
    assert popcount_swar(1 << 32) == 0
    assert popcount_swar((1 << 32) + 7) == 3


@settings(deadline=None, max_examples=250, database=None)
@given(st.integers(min_value=-(2**40), max_value=2**40))
def test_popcount_swar_property_matches_uint32_bit_count(value: int) -> None:
    assert popcount_swar(value) == (value & 0xFFFFFFFF).bit_count()
    naive = 0
    v = value & 0xFFFFFFFF
    while v:
        naive += v & 1
        v >>= 1
    assert popcount_swar(value) == naive
