import math
from dataclasses import dataclass


@dataclass(slots=True)
class _Sample:
    start: float
    last: float
    bytes: int


class QuotaMeter:
    """Measures the byte rate of one group of clients and says how long they must wait."""

    def __init__(self, quota: float, count: int = 11, length: float = 1000) -> None:
        """`quota` in bytes per second; `count` samples of `length` ms, as `quota.window.num`."""
        self._quota = quota
        self._count = count
        self._length = length
        self._samples: list[_Sample] = []

    def record(self, size: int, now: float) -> int:
        """Counts a request and returns the delay in milliseconds. 0 means no throttling."""
        current = self._samples[-1] if self._samples else None
        if current is None or now - current.start >= self._length:
            self._samples.append(_Sample(start=now, last=now, bytes=size))
            # One sample more than needed, because the oldest may lie only partly in the window.
            if len(self._samples) > self._count + 1:
                self._samples.pop(0)
        else:
            current.last = now
            current.bytes += size
        self._samples = [s for s in self._samples if now - s.last < self._count * self._length]

        window = self._window(now)
        rate = sum(s.bytes for s in self._samples) / (window / 1000)
        if rate > self._quota:
            return math.floor(((rate - self._quota) / self._quota) * window + 0.5)
        return 0

    def _window(self, now: float) -> float:
        """A new client counts as if it had been silent before, so a short burst is allowed."""
        elapsed = now - self._samples[0].start
        missing = max(0, self._count - 1 - math.floor(elapsed / self._length))
        return max(elapsed + missing * self._length, 1)
