"""Runs of one GitHub Actions concurrency group (CONCURRENCY_GROUP)."""

from collections import deque
from typing import Literal


class ConcurrencyGroup:
    """Runs are numbered in the order in which they arrive."""

    def __init__(
        self,
        queue: Literal["single", "max"] = "single",
        cancel_in_progress: bool = False,
        limit: int = 100,
    ) -> None:
        if queue == "max" and cancel_in_progress:
            raise ValueError("queue: max and cancel-in-progress: true exclude each other")
        self._queue = queue
        self._cancel_in_progress = cancel_in_progress
        self._limit = limit
        self._stopping = False
        self.running: int | None = None
        self.pending: deque[int] = deque()
        self.finished: list[int] = []
        self.cancelled: list[int] = []

    def arrive(self, run: int) -> None:
        if self.running is None:
            self.running = run
        elif self._queue == "max":
            full = len(self.pending) >= self._limit
            (self.cancelled if full else self.pending).append(run)
        else:
            self.cancelled.extend(self.pending)
            self.pending = deque([run])
            self._stopping = self._cancel_in_progress

    def leave(self) -> None:
        """The running run ends, and only then does the next one start."""
        if self.running is None:
            return
        (self.cancelled if self._stopping else self.finished).append(self.running)
        self._stopping = False
        self.running = self.pending.popleft() if self.pending else None
