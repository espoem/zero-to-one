"""Tests for ring-buffer deque, sentinel linked list and bitwise helpers."""

from __future__ import annotations

from hypothesis import given, settings
from hypothesis import strategies as st

from lib.linear_structures_and_deque import (
    CircularDeque,
    SentinelLinkedList,
    count_set_bits_kernighan,
    countSetBitsKernighan,
    is_power_of_two,
    isPowerOfTwo,
    lowest_set_bit,
    lowestSetBit,
)


def test_circular_deque_operations_and_dynamic_resize() -> None:
    deque = CircularDeque[int](4)
    deque.push_back(10)
    deque.push_back(20)
    deque.push_front(5)
    deque.push_front(1)

    assert deque.length == 4
    assert deque.peek_front() == 1
    assert deque.peek_back() == 20

    deque.push_back(30)
    assert deque.capacity >= 8
    assert deque.pop_front() == 1
    assert deque.pop_front() == 5
    assert deque.pop_back() == 30
    assert deque.pop_back() == 20
    assert deque.pop_front() == 10
    assert deque.pop_front() is None
    assert deque.length == 0


def test_sentinel_linked_list_handles_empty_and_fifo_edges() -> None:
    linked = SentinelLinkedList[str]()
    linked.push_back("Alpha")
    linked.push_back("Beta")
    linked.push_back("Gamma")
    assert linked.length == 3
    assert linked.to_array() == ["Alpha", "Beta", "Gamma"]
    assert linked.pop_front() == "Alpha"
    assert linked.pop_front() == "Beta"
    assert linked.pop_front() == "Gamma"
    assert linked.pop_front() is None
    assert linked.length == 0


def test_bitwise_primitives_match_word_ram_contracts() -> None:
    assert count_set_bits_kernighan(0) == 0
    assert count_set_bits_kernighan(1) == 1
    assert count_set_bits_kernighan(7) == 3
    assert count_set_bits_kernighan(0b10101010) == 4
    assert count_set_bits_kernighan(0xFFFFFFFF) == 32
    assert countSetBitsKernighan is count_set_bits_kernighan
    assert lowest_set_bit(12) == 4
    assert lowest_set_bit(16) == 16
    assert lowest_set_bit(7) == 1
    assert lowestSetBit is lowest_set_bit
    assert is_power_of_two(1)
    assert is_power_of_two(2)
    assert is_power_of_two(1024)
    assert not is_power_of_two(1023)
    assert not is_power_of_two(0)
    assert not is_power_of_two(-8)
    assert isPowerOfTwo is is_power_of_two


@settings(max_examples=150, deadline=None, database=None)
@given(
    st.lists(
        st.tuples(
            st.sampled_from(["pushFront", "pushBack", "popFront", "popBack"]),
            st.integers(),
        )
    )
)
def test_circular_deque_matches_naive_list_model(
    operations: list[tuple[str, int]],
) -> None:
    deque = CircularDeque[int]()
    model: list[int] = []
    for op, val in operations:
        if op == "pushFront":
            deque.push_front(val)
            model.insert(0, val)
        elif op == "pushBack":
            deque.push_back(val)
            model.append(val)
        elif op == "popFront":
            expected = model.pop(0) if model else None
            assert deque.pop_front() == expected
        else:
            expected = model.pop() if model else None
            assert deque.pop_back() == expected
        assert deque.length == len(model)
