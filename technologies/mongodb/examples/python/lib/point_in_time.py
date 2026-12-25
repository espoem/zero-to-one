"""Restore of a backup up to a chosen time."""

from collections.abc import Iterable, Mapping
from typing import NamedTuple


class Entry(NamedTuple):
    """One entry of the oplog. It sets a value, so it can be applied again without harm."""

    time: int
    key: str
    value: int | None


class Backup(NamedTuple):
    """A copy, and the oplog positions when it began and ended."""

    documents: Mapping[str, int]
    started: int
    ended: int


def restore(backup: Backup, log: Iterable[Entry], until: int) -> dict[str, int]:
    """Brings a backup to the state at a chosen time, for example just before a mistake."""
    if until < backup.ended:
        raise ValueError("this backup is too new; take an older one")
    documents = dict(backup.documents)
    for entry in log:
        # invariant: all entries up to this one and after the start are in documents
        if not backup.started < entry.time <= until:
            continue
        if entry.value is None:
            documents.pop(entry.key, None)
        else:
            documents[entry.key] = entry.value
    return documents
