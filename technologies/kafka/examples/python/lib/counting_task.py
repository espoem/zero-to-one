from collections.abc import Sequence


class CountingTask:
    """Counts the keys of one partition and survives the loss of its machine."""

    def __init__(self, records: Sequence[str]) -> None:
        self._input = records
        # These two survive a crash, because Kafka stores them.
        self._changelog: list[tuple[str, int]] = []
        self._committed_offset = 0
        # These three are lost.
        self._store: dict[str, int] = {}
        self._unsent: list[tuple[str, int]] = []
        self._position = 0

    @property
    def offset(self) -> int:
        return self._position

    def count(self, key: str) -> int:
        return self._store.get(key, 0)

    def process(self) -> bool:
        """Processes the next record. Returns False at the end of the input."""
        if self._position >= len(self._input):
            return False
        key = self._input[self._position]
        count = self.count(key) + 1
        self._store[key] = count
        self._unsent.append((key, count))
        self._position += 1
        return True

    def commit(self) -> None:
        """Stores the state changes and the input offset in one transaction."""
        self._changelog.extend(self._unsent)
        self._unsent = []
        self._committed_offset = self._position

    def restart(self) -> None:
        """Rebuilds the state on an empty machine and goes back to the committed offset."""
        self._store = dict(self._changelog)
        self._unsent = []
        self._position = self._committed_offset
