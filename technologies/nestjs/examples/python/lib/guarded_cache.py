"""One key of a cache that never keeps an old value after a change."""

from dataclasses import dataclass, replace
from typing import Literal


@dataclass(frozen=True)
class Slot:
    value: int | None = None
    loading: bool = False
    version: int = 1
    """Grows with each invalidation. A value that was read before does not go into the cache."""

    def look(self) -> tuple["Slot", Literal["hit", "wait", "load"]]:
        """The answer "load" means: you read the database. Keep the version for `store`."""
        if self.value is not None:
            return self, "hit"
        if self.loading:
            return self, "wait"
        return replace(self, loading=True), "load"

    def store(self, version: int, value: int | None) -> "Slot":
        """The end of a load. After an error, the value is None, and somebody else may try."""
        if version != self.version:
            return self
        return replace(self, value=value, loading=False)

    def invalidate(self) -> "Slot":
        """Call it after each change of the database."""
        return Slot(version=self.version + 1)
