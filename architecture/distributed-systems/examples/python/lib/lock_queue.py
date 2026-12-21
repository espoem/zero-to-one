"""Module 08: fair FIFO distributed lock queue (ZooKeeper sequential nodes).

Port of ``examples/lib/lock-queue.ts`` for the distributed-systems track.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass


@dataclass(frozen=True)
class AcquireResult:
    acquired_immediately: bool
    seq: int


@dataclass(frozen=True)
class _QueueEntry:
    client_id: str
    seq: int


class DistributedLockQueue:
    """Fair lock queue waking only the immediate successor on release."""

    def __init__(self) -> None:
        self._sequence_counter = 0
        self._queue: list[_QueueEntry] = []
        self._notifications: dict[str, Callable[[], None]] = {}

    def acquire(self, client_id: str) -> AcquireResult:
        self._sequence_counter += 1
        seq = self._sequence_counter
        self._queue.append(_QueueEntry(client_id=client_id, seq=seq))
        if self._queue[0].client_id == client_id:
            return AcquireResult(acquired_immediately=True, seq=seq)
        return AcquireResult(acquired_immediately=False, seq=seq)

    def watch_predecessor(self, client_id: str, on_wakeup: Callable[[], None]) -> bool:
        idx = -1
        for i, entry in enumerate(self._queue):
            if entry.client_id == client_id:
                idx = i
                break
        if idx <= 0:
            return False
        predecessor = self._queue[idx - 1]
        self._notifications[predecessor.client_id] = on_wakeup
        return True

    def release(self, client_id: str) -> bool:
        if not self._queue or self._queue[0].client_id != client_id:
            return False
        self._queue.pop(0)
        wakeup = self._notifications.get(client_id)
        if wakeup is not None:
            del self._notifications[client_id]
            wakeup()
        return True

    @property
    def current_holder(self) -> str | None:
        if not self._queue:
            return None
        return self._queue[0].client_id
