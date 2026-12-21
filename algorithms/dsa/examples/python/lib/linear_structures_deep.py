"""Modules 02-03 markers: head-index queue, list reversal, SWAR popcount,
Robin Hood hashing, and Rabin-Karp substring search."""

from collections.abc import Callable


class ListNode[T]:
    """Singly linked-list node with mutable ``next`` pointer."""

    __slots__ = ("val", "next")

    def __init__(self, val: T, next: ListNode[T] | None = None) -> None:
        self.val = val
        self.next = next


def reverse_list[T](
    head: ListNode[T] | None,
    check: Callable[[ListNode[T] | None, ListNode[T] | None], None] | None = None,
) -> ListNode[T] | None:
    """Reverse a singly linked list in place, optionally checking the invariant.

    Before each iteration ``check(prev, curr)`` observes ``prev`` heading the
    reversed prefix and ``curr`` heading the untouched suffix.
    """
    prev: ListNode[T] | None = None
    curr = head
    while curr is not None:
        if check is not None:
            check(prev, curr)
        nxt = curr.next
        curr.next = prev
        prev = curr
        curr = nxt
    return prev


def popcount_swar(value: int) -> int:
    """Count set bits in the low 32 bits of ``value`` using SWAR arithmetic.

    Mirrors JavaScript ``>>> 0``: any integer is interpreted modulo 2^32, so
    negative inputs behave like their two's-complement uint32 representation.
    """
    v = value & 0xFFFFFFFF
    v = v - ((v >> 1) & 0x55555555)
    v = (v & 0x33333333) + ((v >> 2) & 0x33333333)
    v = (v + (v >> 4)) & 0x0F0F0F0F
    return ((v * 0x01010101) >> 24) & 0xFF


reverseList = reverse_list

popcountSwar = popcount_swar
