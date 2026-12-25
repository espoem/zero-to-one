from collections.abc import Sequence
from dataclasses import dataclass
from typing import Literal


@dataclass(frozen=True, slots=True)
class Set:
    key: str
    value: str


@dataclass(frozen=True, slots=True)
class IncrBy:
    key: str
    amount: int


type Command = Set | IncrBy


@dataclass(frozen=True, slots=True)
class Compare:
    kind: Literal["IFEQ", "IFNE"]
    key: str
    value: str


@dataclass(frozen=True, slots=True)
class Exists:
    kind: Literal["NX", "XX"]
    key: str


type Condition = Compare | Exists


@dataclass(frozen=True, slots=True)
class Failure:
    error: str


type Reply = str | Failure
"""One reply for each command. A failed command does not undo or stop the others."""


class TransactionStore:
    """A server that remembers for each key how often it was changed."""

    def __init__(self) -> None:
        self._values: dict[str, str] = {}
        self._changes: dict[str, int] = {}

    def get(self, key: str) -> str | None:
        return self._values.get(key)

    def changes_of(self, key: str) -> int:
        return self._changes.get(key, 0)

    def run(self, command: Command) -> Reply:
        match command:
            case Set(key, value):
                self._write(key, value)
                return "OK"
            case IncrBy(key, amount):
                try:
                    following = str(int(self._values.get(key, "0")) + amount)
                except ValueError:
                    return Failure("ERR value is not an integer")
                self._write(key, following)
                return following

    def _write(self, key: str, value: str) -> None:
        self._values[key] = value
        self._changes[key] = self.changes_of(key) + 1


class Transaction:
    """What one connection remembers between WATCH and EXEC."""

    def __init__(self, store: TransactionStore) -> None:
        self._store = store
        self._watched: dict[str, int] = {}

    def watch(self, key: str) -> None:
        """The first WATCH of a key counts."""
        self._watched.setdefault(key, self._store.changes_of(key))

    def exec(
        self, commands: Sequence[Command], conditions: Sequence[Condition] = ()
    ) -> list[Reply] | None:
        """Returns None and does nothing if a watched key was changed or a condition fails."""
        unchanged = all(self._store.changes_of(key) == seen for key, seen in self._watched.items())
        self._watched.clear()
        if not unchanged or not all(map(self._holds, conditions)):
            return None
        return [self._store.run(command) for command in commands]

    def _holds(self, condition: Condition) -> bool:
        present = self._store.get(condition.key)
        match condition:
            case Exists(kind):
                return (present is None) == (kind == "NX")
            case Compare(kind, _, value):
                return (present == value) == (kind == "IFEQ")
