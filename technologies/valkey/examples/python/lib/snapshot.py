from collections.abc import Mapping


class SnapshotStore:
    """A store that can write a snapshot of one moment while clients go on writing."""

    def __init__(self) -> None:
        self._values: dict[str, str] = {}
        # Keys that existed at the start of the snapshot and are not saved yet.
        self._waiting: dict[str, None] = {}
        self._saved: dict[str, str] = {}

    def get(self, key: str) -> str | None:
        return self._values.get(key)

    def set(self, key: str, value: str) -> None:
        self._save(key)
        self._values[key] = value

    def delete(self, key: str) -> None:
        self._save(key)
        self._values.pop(key, None)

    def start_snapshot(self) -> None:
        self._waiting = dict.fromkeys(self._values)
        self._saved = {}

    def save_next(self) -> bool:
        """Saves the next key. The background thread calls this until nothing is left."""
        if self._waiting:
            self._save(next(iter(self._waiting)))
        return bool(self._waiting)

    @property
    def snapshot(self) -> Mapping[str, str] | None:
        """The finished snapshot, or None while keys are missing."""
        return None if self._waiting else self._saved

    def _save(self, key: str) -> None:
        """Must run before each change, so that the snapshot gets the old value."""
        if key in self._waiting:
            del self._waiting[key]
            self._saved[key] = self._values[key]
