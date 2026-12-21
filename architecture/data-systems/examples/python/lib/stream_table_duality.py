"""Stream-table duality and log compaction engine (architecture/data-systems Module 11)."""

from __future__ import annotations

import time
from dataclasses import dataclass


@dataclass
class StreamEvent:
    offset: int
    key: str
    value: str | None
    timestamp: int


class StreamTableEngine:
    """Append-only event log that folds into a table and supports key compaction."""

    def __init__(self) -> None:
        self.events: list[StreamEvent] = []
        self._current_offset = 0

    def append(self, key: str, value: str | None, timestamp: int | None = None) -> StreamEvent:
        ts = int(time.time() * 1000) if timestamp is None else timestamp
        event = StreamEvent(
            offset=self._current_offset,
            key=key,
            value=value,
            timestamp=ts,
        )
        self._current_offset += 1
        self.events.append(event)
        return event

    def materialize_table(self) -> dict[str, str]:
        table: dict[str, str] = {}
        for event in self.events:
            if event.value is None:
                table.pop(event.key, None)
            else:
                table[event.key] = event.value
        return table

    def compact_log(self) -> list[StreamEvent]:
        latest_per_key: dict[str, StreamEvent] = {}
        for event in self.events:
            latest_per_key[event.key] = event

        compacted = [event for event in latest_per_key.values() if event.value is not None]
        compacted.sort(key=lambda event: event.offset)
        return compacted
