from collections.abc import Mapping
from dataclasses import dataclass

UNAVAILABLE = "__debezium_unavailable_value"
"""Debezium sends this text for a large PostgreSQL value that the update did not change."""

type Row = Mapping[str, str | int | None]


@dataclass(frozen=True)
class ChangeEvent:
    key: str
    lsn: int
    """Position in the database log."""
    after: Row | None
    """None means that the row was deleted."""


class TableCopy:
    """Copies a table from change events that may arrive more than once."""

    def __init__(self) -> None:
        self._entries: dict[str, tuple[int, Row | None]] = {}

    def apply(self, event: ChangeEvent) -> bool:
        """Returns False if this change or a newer one of the same row was applied before."""
        lsn, row = self._entries.get(event.key, (-1, None))
        if event.lsn <= lsn:
            return False
        after = None if event.after is None else _complete(event.after, row or {})
        self._entries[event.key] = (event.lsn, after)
        return True

    def get(self, key: str) -> Row | None:
        return self._entries.get(key, (0, None))[1]


def _complete(after: Row, before: Row) -> Row:
    for column, value in after.items():
        if value == UNAVAILABLE and column not in before:
            raise ValueError(f"the old value of {column} is not known")
    return {
        column: before[column] if value == UNAVAILABLE else value for column, value in after.items()
    }
