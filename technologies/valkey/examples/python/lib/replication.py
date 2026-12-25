from __future__ import annotations

from typing import Literal


class ReplicatedLog:
    """One server. Its data are the list of all writes, so that two servers are easy to compare."""

    def __init__(self, history: str, backlog_length: int) -> None:
        self.data: list[str] = []
        self._backlog_length = backlog_length
        # Names one history of the data.
        self._history = history
        # The history before the promotion, valid only up to this offset.
        self._previous: tuple[str, int] | None = None

    def write(self, value: str) -> None:
        self.data.append(value)

    def promote(self, new_history: str) -> None:
        """Makes a replica the new primary.

        From here on its data can differ from the old primary.
        """
        self._previous = (self._history, len(self.data))
        self._history = new_history

    def sync_from(self, primary: ReplicatedLog) -> Literal["partial", "full"]:
        """Brings this server to the state of the primary.

        If possible, only the missing part is sent.
        """
        offset = len(self.data)
        partial = primary._can_continue(self._history, offset)
        if partial:
            self.data += primary.data[offset:]
        else:
            self.data = primary.data.copy()
        self._history = primary._history
        self._previous = primary._previous
        return "partial" if partial else "full"

    def _can_continue(self, history: str, offset: int) -> bool:
        known = {self._history: len(self.data)}
        if self._previous is not None:
            name, until = self._previous
            known.setdefault(name, until)
        until = known.get(history, -1)
        return offset <= until and len(self.data) - offset <= self._backlog_length
