from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class Hit[V]:
    value: V


@dataclass(frozen=True, slots=True)
class Load:
    """The caller has to load the value and store it with this lease."""

    lease: int


@dataclass(frozen=True, slots=True)
class Wait:
    """Somebody else is loading the value."""


type Lookup[V] = Hit[V] | Load | Wait


class LeasedCache[V]:
    """A cache in which only the holder of a valid lease may store a value."""

    def __init__(self) -> None:
        # A lease is stored as `Load`, a value as `Hit`.
        self._entries: dict[str, Hit[V] | Load] = {}
        self._last_lease = 0

    def get(self, key: str) -> Lookup[V]:
        entry = self._entries.get(key)
        match entry:
            case Hit():
                return entry
            case Load():
                return Wait()
            case None:
                self._last_lease += 1
                lease = Load(self._last_lease)
                self._entries[key] = lease
                return lease

    def peek(self, key: str) -> V | None:
        """Reads without taking a lease."""
        entry = self._entries.get(key)
        return entry.value if isinstance(entry, Hit) else None

    def store(self, key: str, lease: int, value: V) -> bool:
        """Returns False if the lease is not valid any more. Then the value may be old."""
        if self._entries.get(key) != Load(lease):
            return False
        self._entries[key] = Hit(value)
        return True

    def remove(self, key: str) -> None:
        """For a change of the data, for a lost lease and for the end of the lifetime."""
        self._entries.pop(key, None)
