from collections.abc import Mapping
from dataclasses import dataclass


@dataclass(frozen=True)
class Watermark:
    high: bool


@dataclass(frozen=True)
class Change:
    key: str
    row: str | None
    """None means that the row was deleted."""


type TableLogEntry = Watermark | Change


@dataclass(frozen=True)
class RowEvent:
    key: str
    row: str | None
    from_snapshot: bool


class ChunkWindow:
    """Merges one chunk of a table with the changes that happen while the chunk is read."""

    def __init__(self) -> None:
        self._changed: set[str] | None = None
        self._chunk: Mapping[str, str] | None = None

    def load(self, chunk: Mapping[str, str]) -> None:
        """Takes the rows that were selected after the low and before the high watermark."""
        self._chunk = chunk

    def read(self, entry: TableLogEntry) -> list[RowEvent]:
        """Handles the next entry of the database log and returns the events to send."""
        if isinstance(entry, Change):
            if self._changed is not None:
                self._changed.add(entry.key)
            return [RowEvent(entry.key, entry.row, from_snapshot=False)]
        if not entry.high:
            self._changed = set()
            return []
        changed, chunk = self._changed, self._chunk
        if changed is None or chunk is None:
            raise ValueError("high watermark without a chunk")
        self._changed = self._chunk = None
        return [
            RowEvent(key, row, from_snapshot=True)
            for key, row in chunk.items()
            if key not in changed
        ]
