from collections.abc import Callable
from dataclasses import dataclass

type Compare[T] = Callable[[T, T], int]


@dataclass(slots=True)
class _Leaf[T]:
    items: list[T]


@dataclass(slots=True)
class _Inner[T]:
    """`sizes[i]` is the number of items below `children[i]`, `lowest[i]` the first of them."""

    children: list[Node[T]]
    sizes: list[int]
    lowest: list[T]


type Node[T] = _Leaf[T] | _Inner[T]


class RankedTree[T]:
    """A sorted collection without duplicates that knows the position of every item."""

    def __init__(self, compare: Compare[T], capacity: int = 61) -> None:
        if capacity < 3:
            raise ValueError("a node needs room for at least three entries")
        self._root: Node[T] = _Leaf([])
        self._size = 0
        self._compare = compare
        self._capacity = capacity

    @property
    def size(self) -> int:
        """The number of items currently stored in the tree."""
        return self._size

    def insert(self, item: T) -> bool:
        """Returns False if the item was there before."""
        added, right = self._insert(self._root, item)
        if right is not None:
            self._root = self._parent_of([self._root, right])
        if added:
            self._size += 1
        return added

    def delete(self, item: T) -> bool:
        """Returns False if the item was not there."""
        if not self._delete(self._root, item):
            return False
        self._size -= 1
        while isinstance(self._root, _Inner) and len(self._root.children) == 1:
            self._root = self._root.children[0]
        return True

    def rank_of(self, item: T) -> int | None:
        """How many items come before this one, or None if the item is missing."""
        node = self._root
        before = 0
        # invariant: before items lie to the left of node, and the item can only be below node
        while isinstance(node, _Inner):
            index = self._child_for(node, item)
            before += sum(node.sizes[:index])
            node = node.children[index]
        position = self._first_not_below(node.items, item)
        if position < len(node.items) and self._compare(node.items[position], item) == 0:
            return before + position
        return None

    def at(self, rank: int) -> T | None:
        """The item at this position, counted from 0."""
        if rank < 0 or rank >= self._size:
            return None
        node = self._root
        left = rank
        while isinstance(node, _Inner):
            index = 0
            while left >= node.sizes[index]:
                left -= node.sizes[index]
                index += 1
            node = node.children[index]
        return node.items[left]

    def _insert(self, node: Node[T], item: T) -> tuple[bool, Node[T] | None]:
        if isinstance(node, _Leaf):
            position = self._first_not_below(node.items, item)
            if position < len(node.items) and self._compare(node.items[position], item) == 0:
                return False, None
            node.items.insert(position, item)
            if len(node.items) <= self._capacity:
                return True, None
            half = len(node.items) >> 1
            right = _Leaf(node.items[half:])
            del node.items[half:]
            return True, right
        index = self._child_for(node, item)
        added, split = self._insert(node.children[index], item)
        if not added:
            return False, None
        self._refresh(node, index)
        if split is None:
            return True, None
        node.children.insert(index + 1, split)
        node.sizes.insert(index + 1, _size_of(split))
        node.lowest.insert(index + 1, _lowest_of(split))
        if len(node.children) <= self._capacity:
            return True, None
        half = len(node.children) >> 1
        right_inner = _Inner(node.children[half:], node.sizes[half:], node.lowest[half:])
        del node.children[half:]
        del node.sizes[half:]
        del node.lowest[half:]
        return True, right_inner

    def _delete(self, node: Node[T], item: T) -> bool:
        if isinstance(node, _Leaf):
            position = self._first_not_below(node.items, item)
            if position >= len(node.items) or self._compare(node.items[position], item) != 0:
                return False
            del node.items[position]
            return True
        index = self._child_for(node, item)
        if not self._delete(node.children[index], item):
            return False
        if node.sizes[index] == 1:
            del node.children[index]
            del node.sizes[index]
            del node.lowest[index]
        else:
            self._refresh(node, index)
        return True

    def _parent_of(self, children: list[Node[T]]) -> _Inner[T]:
        return _Inner(children, [_size_of(c) for c in children], [_lowest_of(c) for c in children])

    def _refresh(self, node: _Inner[T], index: int) -> None:
        node.sizes[index] = _size_of(node.children[index])
        node.lowest[index] = _lowest_of(node.children[index])

    def _child_for(self, node: _Inner[T], item: T) -> int:
        """The last child that starts at or before the item, or the first child."""
        next_index = next(
            (i for i, low in enumerate(node.lowest) if self._compare(low, item) > 0),
            -1,
        )
        if next_index == -1:
            return len(node.children) - 1
        return max(0, next_index - 1)

    def _first_not_below(self, items: list[T], item: T) -> int:
        low = 0
        high = len(items)
        # invariant: items before low are smaller, items from high on are not
        while low < high:
            middle = (low + high) >> 1
            if self._compare(items[middle], item) < 0:
                low = middle + 1
            else:
                high = middle
        return low


def _size_of[T](node: Node[T]) -> int:
    if isinstance(node, _Leaf):
        return len(node.items)
    return sum(node.sizes)


def _lowest_of[T](node: Node[T]) -> T:
    return node.items[0] if isinstance(node, _Leaf) else node.lowest[0]
