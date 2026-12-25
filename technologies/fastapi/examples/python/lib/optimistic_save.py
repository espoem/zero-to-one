"""Changes to a stored value without a lock."""

from collections.abc import Callable
from dataclasses import dataclass
from typing import Protocol


@dataclass(frozen=True)
class Row[T]:
    """A stored value and the number of times it has changed."""

    version: int
    value: T


def save[T](stored: Row[T], seen: Row[T], value: T) -> Row[T] | None:
    """Returns the new row, or `None` if somebody has changed the row since `seen` was read."""
    if stored.version != seen.version:
        return None
    return Row(stored.version + 1, value)


class Store[T](Protocol):
    """`write` compares and stores in one step, as `UPDATE … WHERE version = …` does."""

    async def read(self) -> Row[T]: ...

    async def write(self, seen: Row[T], value: T) -> Row[T] | None: ...


async def change[T](store: Store[T], apply: Callable[[T], T], attempts: int) -> Row[T] | None:
    """Applies a change to the newest value. After a conflict it reads again and repeats."""
    for _ in range(attempts):
        seen = await store.read()
        if (result := await store.write(seen, apply(seen.value))) is not None:
            return result
    return None
