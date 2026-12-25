"""The steps of a release that replaces all processes one after the other."""

from dataclasses import dataclass
from typing import Literal

Step = Literal["stop old", "start new", "wait", "done"]


@dataclass(frozen=True)
class Fleet:
    old: int
    starting: int = 0
    """New processes that do not answer yet."""
    ready: int = 0
    """New processes that answer."""


def next_step(fleet: Fleet, size: int, extra: int) -> Step:
    """The caller asks again after each change. `extra` processes may run above `size`."""
    if fleet.old == 0 and fleet.ready >= size:
        return "done"
    if fleet.old > 0 and fleet.old + fleet.ready > size:
        return "stop old"
    new = fleet.starting + fleet.ready
    if new < size and fleet.old + new < size + extra:
        return "start new"
    return "wait"
