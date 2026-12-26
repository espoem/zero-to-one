"""Modules 04-06 markers: elementary/3-way sorting, Kadane, sweep-line overlap,
Morris traversal, binary lifting, and Fenwick tree."""

import heapq
from collections.abc import Iterable, Sequence


class TreeNode[T]:
    """Binary tree node for Morris traversal."""

    __slots__ = ("val", "left", "right")

    def __init__(self, val: T) -> None:
        self.val = val
        self.left: TreeNode[T] | None = None
        self.right: TreeNode[T] | None = None


def morris_in_order[T](root: TreeNode[T] | None) -> list[T]:
    """In-order traversal in O(1) auxiliary space using temporary right threads."""
    result: list[T] = []
    curr = root
    while curr is not None:
        if curr.left is None:
            result.append(curr.val)
            curr = curr.right
        else:
            pred = curr.left
            while pred.right is not None and pred.right is not curr:
                pred = pred.right
            if pred.right is None:
                pred.right = curr
                curr = curr.left
            else:
                pred.right = None
                result.append(curr.val)
                curr = curr.right
    return result


class FenwickTree:
    """1-indexed internally Fenwick tree (binary indexed tree) over [0, size)."""

    __slots__ = ("_size", "_tree")

    def __init__(self, size: int) -> None:
        if size < 0:
            raise ValueError("size must be non-negative")
        self._size = size
        self._tree: list[float] = [0] * (size + 1)

    @property
    def size(self) -> int:
        return self._size

    def add(self, index: int, delta: float) -> None:
        if not 0 <= index < self._size:
            raise IndexError(f"index {index} out of range for size {self._size}")
        i = index + 1
        while i < len(self._tree):
            self._tree[i] += delta
            i += i & -i

    def prefix_sum(self, index: int) -> float:
        if index < 0:
            return 0
        if index >= self._size:
            raise IndexError(f"index {index} out of range for size {self._size}")
        total: float = 0
        i = index + 1
        while i > 0:
            total += self._tree[i]
            i -= i & -i
        return total

    def range_sum(self, left: int, right: int) -> float:
        if right < 0:
            return 0
        return self.prefix_sum(right) - (self.prefix_sum(left - 1) if left > 0 else 0)

    def prefixSum(self, index: int) -> float:
        return self.prefix_sum(index)

    def rangeSum(self, left: int, right: int) -> float:
        return self.range_sum(left, right)


morrisInOrder = morris_in_order


def largest_k(values: Iterable[int], k: int) -> list[int]:
    """The k largest values of a stream, largest first, with at most k values in memory."""
    if k < 0:
        raise ValueError("k must be a non-negative integer")
    kept: list[int] = []
    for value in values:
        if len(kept) < k:
            heapq.heappush(kept, value)
        elif k > 0 and value > kept[0]:
            heapq.heapreplace(kept, value)
    return sorted(kept, reverse=True)


def merge_sorted(lists: Sequence[Sequence[int]]) -> list[int]:
    """Merge sorted lists. Equal values keep the order of the lists."""
    heads = [(items[0], index, 0) for index, items in enumerate(lists) if items]
    heapq.heapify(heads)
    merged: list[int] = []
    while heads:
        value, index, position = heads[0]
        merged.append(value)
        if position + 1 < len(lists[index]):
            heapq.heapreplace(heads, (lists[index][position + 1], index, position + 1))
        else:
            heapq.heappop(heads)
    return merged


largestK = largest_k

mergeSorted = merge_sorted
