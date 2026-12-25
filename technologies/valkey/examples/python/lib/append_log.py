from collections import Counter

type Change = tuple[str, int]


class AppendLog:
    """Counters that survive a crash: a base file, and files with the changes after it."""

    def __init__(self) -> None:
        self._memory: Counter[str] = Counter()
        self._base: Counter[str] = Counter()
        self._files: list[list[Change]] = [[]]
        # Changes that the operating system has, but not yet the disk.
        self._unsynced: list[Change] = []
        self._next_base: Counter[str] | None = None

    def get(self, key: str) -> int:
        return self._memory[key]

    def add(self, key: str, amount: int) -> None:
        self._memory[key] += amount
        self._unsynced.append((key, amount))

    def sync(self) -> None:
        self._files[-1] += self._unsynced
        self._unsynced = []

    def start_rewrite(self) -> None:
        """From now on changes go to a new file, and a new base is written in the background."""
        self.sync()
        self._files.append([])
        self._next_base = self._memory.copy()

    def finish_rewrite(self) -> None:
        """Replaces the old base and the old files in one step."""
        if self._next_base is not None:
            self._base, self._files = self._next_base, self._files[-1:]
            self._next_base = None

    def crash(self) -> None:
        """The power fails. The server starts again with what the disk has."""
        self._memory = self._base.copy()
        for file in self._files:
            for key, amount in file:
                self._memory[key] += amount
        self._unsynced = []
        self._next_base = None

    @property
    def entries(self) -> int:
        return sum(map(len, self._files))
