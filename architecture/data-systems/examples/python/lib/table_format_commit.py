"""Optimistic commit of a table format (COMMIT_CHANGE)."""

from dataclasses import dataclass
from typing import Literal

CommitResult = Literal["committed", "conflict", "gave-up"]


@dataclass(frozen=True, slots=True)
class TableVersion:
    version: int = 0
    files: tuple[str, ...] = ()


@dataclass(frozen=True, slots=True)
class FileChange:
    add: tuple[str, ...] = ()
    remove: tuple[str, ...] = ()


class TableCatalog:
    """Holds the pointer to the current version of one table. The swap is the only atomic step."""

    def __init__(self) -> None:
        self._current = TableVersion()

    def load(self) -> TableVersion:
        return self._current

    def swap(self, expected_version: int, following: TableVersion) -> bool:
        if self._current.version != expected_version:
            return False
        self._current = following
        return True


def apply_change(base: TableVersion, change: FileChange) -> TableVersion | None:
    """Return the next version, or None if a file that the change replaces is gone."""
    if not set(change.remove) <= set(base.files):
        return None
    kept = tuple(file for file in base.files if file not in change.remove)
    return TableVersion(base.version + 1, kept + change.add)


def commit_change(catalog: TableCatalog, change: FileChange, attempts: int = 4) -> CommitResult:
    """Repeat the change on the newest version, at most `attempts` times."""
    for _ in range(attempts):
        base = catalog.load()
        following = apply_change(base, change)
        if following is None:
            return "conflict"
        if catalog.swap(base.version, following):
            return "committed"
    return "gave-up"
