"""Module 02 support: ring-buffer deque, sentinel linked list and bitwise helpers."""

from __future__ import annotations

from typing import cast


class CircularDeque[T]:
    """Double-ended queue backed by a power-of-two circular buffer."""

    __slots__ = ("_buffer", "_head", "_tail", "_count")

    def __init__(self, initial_capacity: int = 8) -> None:
        capacity = 1
        while capacity < initial_capacity:
            capacity <<= 1
        self._buffer: list[T | None] = [None] * capacity
        self._head = 0
        self._tail = 0
        self._count = 0

    @property
    def length(self) -> int:
        return self._count

    @property
    def capacity(self) -> int:
        return len(self._buffer)

    def push_back(self, item: T) -> None:
        if self._count == len(self._buffer):
            self._resize(len(self._buffer) * 2)
        self._buffer[self._tail] = item
        self._tail = (self._tail + 1) & (len(self._buffer) - 1)
        self._count += 1

    def push_front(self, item: T) -> None:
        if self._count == len(self._buffer):
            self._resize(len(self._buffer) * 2)
        self._head = (self._head - 1 + len(self._buffer)) & (len(self._buffer) - 1)
        self._buffer[self._head] = item
        self._count += 1

    def pop_front(self) -> T | None:
        if self._count == 0:
            return None
        item = self._buffer[self._head]
        self._buffer[self._head] = None
        self._head = (self._head + 1) & (len(self._buffer) - 1)
        self._count -= 1
        return item

    def pop_back(self) -> T | None:
        if self._count == 0:
            return None
        self._tail = (self._tail - 1 + len(self._buffer)) & (len(self._buffer) - 1)
        item = self._buffer[self._tail]
        self._buffer[self._tail] = None
        self._count -= 1
        return item

    def peek_front(self) -> T | None:
        return None if self._count == 0 else self._buffer[self._head]

    def peek_back(self) -> T | None:
        if self._count == 0:
            return None
        index = (self._tail - 1 + len(self._buffer)) & (len(self._buffer) - 1)
        return self._buffer[index]

    def _resize(self, new_capacity: int) -> None:
        new_buffer: list[T | None] = [None] * new_capacity
        old_mask = len(self._buffer) - 1
        for i in range(self._count):
            new_buffer[i] = self._buffer[(self._head + i) & old_mask]
        self._buffer = new_buffer
        self._head = 0
        self._tail = self._count


class ListNode[T]:
    """Doubly linked list node; a sentinel node participates in the circular links."""

    __slots__ = ("value", "prev", "next")

    def __init__(
        self,
        value: T | None,
        prev: ListNode[T] | None = None,
        next_node: ListNode[T] | None = None,
    ) -> None:
        self.value = value
        self.prev = prev if prev is not None else self
        self.next = next_node if next_node is not None else self


class SentinelLinkedList[T]:
    """Queue/list with a sentinel node eliminating head/tail edge cases."""

    __slots__ = ("_sentinel", "_count")

    def __init__(self) -> None:
        self._sentinel: ListNode[T] = ListNode[T](None)
        self._count = 0

    @property
    def length(self) -> int:
        return self._count

    def push_back(self, value: T) -> None:
        node = ListNode[T](value, self._sentinel.prev, self._sentinel)
        self._sentinel.prev.next = node
        self._sentinel.prev = node
        self._count += 1

    def pop_front(self) -> T | None:
        if self._count == 0:
            return None
        first = self._sentinel.next
        self._sentinel.next = first.next
        first.next.prev = self._sentinel
        self._count -= 1
        return first.value

    def to_array(self) -> list[T]:
        result: list[T] = []
        current = self._sentinel.next
        while current is not self._sentinel:
            result.append(cast(T, current.value))
            current = current.next
        return result


def count_set_bits_kernighan(n: int) -> int:
    count = 0
    x = n & 0xFFFFFFFF
    while x > 0:
        x = (x & (x - 1)) & 0xFFFFFFFF
        count += 1
    return count


def lowest_set_bit(n: int) -> int:
    return n & -n


def is_power_of_two(n: int) -> bool:
    return n > 0 and (n & (n - 1)) == 0


countSetBitsKernighan = count_set_bits_kernighan
lowestSetBit = lowest_set_bit
isPowerOfTwo = is_power_of_two
