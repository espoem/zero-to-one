"""Keeps several versions of each value, so that readers and writers do not wait."""

from collections import defaultdict
from dataclasses import dataclass, field


class WriteConflictError(Exception):
    """Another transaction has changed the value. Start again."""


@dataclass(frozen=True)
class Version:
    """A committed value and the time of the commit."""

    value: int
    time: int


@dataclass
class Transaction:
    """The transaction sees the versions up to its start."""

    start: int
    writes: dict[str, int] = field(default_factory=dict)


class SnapshotStore:
    """Transactions with snapshot isolation."""

    def __init__(self) -> None:
        self._time = 0
        self._versions: defaultdict[str, list[Version]] = defaultdict(list)
        self._open: dict[str, Transaction] = {}

    def committed(self, key: str) -> int | None:
        """The value for a reader outside of all transactions."""
        versions = self._versions[key]
        return versions[-1].value if versions else None

    def begin(self, name: str) -> None:
        self._open[name] = Transaction(self._time)

    def is_open(self, name: str) -> bool:
        return name in self._open

    def read(self, name: str, key: str) -> int | None:
        """Reads the own write, or the newest version from before the start."""
        transaction = self._open[name]
        if key in transaction.writes:
            return transaction.writes[key]
        visible = [v.value for v in self._versions[key] if v.time <= transaction.start]
        return visible[-1] if visible else None

    def write(self, name: str, key: str, value: int) -> None:
        """The first writer wins. The second one is aborted at once and must start again."""
        transaction = self._open[name]
        newer = any(version.time > transaction.start for version in self._versions[key])
        others = (other for other in self._open.values() if other is not transaction)
        if newer or any(key in other.writes for other in others):
            self.abort(name)
            raise WriteConflictError(f"{key} was changed by another transaction")
        transaction.writes[key] = value

    def commit(self, name: str) -> None:
        self._time += 1
        for key, value in self._open.pop(name).writes.items():
            # invariant: the versions of a key are sorted by time, and no time appears twice
            self._versions[key].append(Version(value, self._time))

    def abort(self, name: str) -> None:
        """Forgets the transaction and everything that it wrote."""
        self._open.pop(name, None)
