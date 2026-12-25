"""The last events of a feed, so that a client can continue after a lost connection."""

from collections import deque


class Feed[T]:
    """Keeps at most `size` events. The ids are 1, 2, 3, … without a gap."""

    def __init__(self, size: int) -> None:
        self._events: deque[T] = deque(maxlen=size)
        self.newest = 0

    def publish(self, data: T) -> int:
        self._events.append(data)
        self.newest += 1
        return self.newest

    def after(self, seen: int) -> list[tuple[int, T]] | None:
        """Everything after the last event that a client has seen.

        `None` means that the feed no longer has all of it, or that the id is newer than the feed.
        """
        oldest = self.newest - len(self._events) + 1
        if not oldest - 1 <= seen <= self.newest:
            return None
        return [(id, self._events[id - oldest]) for id in range(seen + 1, self.newest + 1)]
