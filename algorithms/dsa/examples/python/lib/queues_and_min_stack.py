"""Modules 02-03 markers: head-index queue, list reversal, SWAR popcount,
Robin Hood hashing, and Rabin-Karp substring search."""


class HeadIndexQueue[T]:
    """FIFO queue backed by an array and a head index with compaction.

    ``moved`` counts live entries copied during compaction; each dequeue
    triggers compaction only once at least 32 dead slots have accumulated and
    at least half the backing array is dead, keeping total copying linear.
    """

    __slots__ = ("_items", "_head", "moved")

    def __init__(self) -> None:
        self._items: list[T | None] = []
        self._head = 0
        self.moved = 0

    @property
    def length(self) -> int:
        return len(self._items) - self._head

    def __len__(self) -> int:
        return self.length

    def enqueue(self, item: T) -> None:
        self._items.append(item)

    def dequeue(self) -> T | None:
        if self._head == len(self._items):
            return None
        item = self._items[self._head]
        self._items[self._head] = None
        self._head += 1
        if self._head >= 32 and self._head * 2 >= len(self._items):
            self.moved += len(self._items) - self._head
            self._items = self._items[self._head :]
            self._head = 0
        return item
