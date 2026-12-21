"""Pure state model of ``asyncio.Queue`` backpressure and shutdown for Module 10."""

from __future__ import annotations


class QueueShutDownError(Exception):
    """Raised when an operation targets a shut-down queue."""


class QueueFullError(Exception):
    """Raised when putting into a bounded full queue without awaiting."""


class QueueEmptyError(Exception):
    """Raised when getting from an empty open queue without awaiting."""


class BoundedQueue:
    """A non-blocking model of ``asyncio.Queue`` semantics."""

    def __init__(self, maxsize: int) -> None:
        self.maxsize = maxsize
        self._items: list[int] = []
        self._shut_down = False

    def qsize(self) -> int:
        return len(self._items)

    def full(self) -> bool:
        return self.maxsize > 0 and len(self._items) >= self.maxsize

    def is_shutdown(self) -> bool:
        return self._shut_down

    def put_nowait(self, item: int) -> None:
        if self._shut_down:
            raise QueueShutDownError("Queue is shut down")
        if self.maxsize > 0 and self.full():
            raise QueueFullError("Queue is full")
        self._items.append(item)

    def get_nowait(self) -> int:
        if self._items:
            return self._items.pop(0)
        if self._shut_down:
            raise QueueShutDownError("Queue is shut down")
        raise QueueEmptyError("Queue is empty")

    def shutdown(self, immediate: bool = False) -> None:
        self._shut_down = True
        if immediate:
            self._items.clear()
