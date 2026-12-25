from dataclasses import dataclass


@dataclass(frozen=True)
class WindowCount:
    key: str
    start: int
    count: int


class WindowedCount:
    """Counts records per key and time window, and closes a window when enough time has passed."""

    def __init__(self, size: int, grace: int) -> None:
        self._size = size
        self._grace = grace
        self._open: dict[int, dict[str, int]] = {}
        self._stream_time = 0

    def add(self, key: str, timestamp: int) -> WindowCount | None:
        """Counts one record. Returns the new count, or None if its window is already closed."""
        self._stream_time = max(self._stream_time, timestamp)
        start = timestamp - (timestamp % self._size)
        if self._is_closed(start):
            return None
        counts = self._open.setdefault(start, {})
        count = counts.get(key, 0) + 1
        counts[key] = count
        return WindowCount(key, start, count)

    def take_closed(self) -> list[WindowCount]:
        """Removes the closed windows and returns their final counts, oldest window first."""
        starts = sorted(start for start in self._open if self._is_closed(start))
        closed: list[WindowCount] = []
        for start in starts:
            counts = self._open.pop(start)
            closed.extend(WindowCount(key, start, count) for key, count in counts.items())
        return closed

    def _is_closed(self, start: int) -> bool:
        return start + self._size + self._grace <= self._stream_time
