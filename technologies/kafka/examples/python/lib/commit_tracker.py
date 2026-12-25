from collections import deque
from dataclasses import dataclass


@dataclass
class _Pending:
    offset: int
    done: bool = False


class CommitTracker:
    def __init__(self, position: int) -> None:
        self._pending: deque[_Pending] = deque()
        self._committable = position

    @property
    def position(self) -> int:
        return self._committable

    def start(self, offset: int) -> None:
        last = self._pending[-1].offset if self._pending else self._committable - 1
        if offset <= last:
            raise ValueError(f"offset {offset} is not after {last}")
        self._pending.append(_Pending(offset=offset))

    def finish(self, offset: int) -> None:
        record = next((item for item in self._pending if item.offset == offset), None)
        if record is None:
            raise ValueError(f"offset {offset} is not in progress")
        record.done = True
        while self._pending and self._pending[0].done:
            self._committable = self._pending.popleft().offset + 1
