"""The last events of a feed, for clients that lose the connection for a moment."""

from collections import deque


class Feed[T]:
    def __init__(self, run: int, keep: int) -> None:
        """`run` is a new number after each start of the server: the IDs begin again."""
        self.run = run
        self.last_id = 0
        self.events: deque[tuple[int, T]] = deque(maxlen=keep)

    def publish(self, data: T) -> None:
        self.last_id += 1
        self.events.append((self.last_id, data))

    def resume(self, run: int, seen: int) -> list[tuple[int, T]] | None:
        """Return the missed events. None means: the feed does not know them any more, reload."""
        oldest = self.last_id - len(self.events) + 1
        if run != self.run or seen + 1 < oldest:
            return None
        return [event for event in self.events if event[0] > seen]
