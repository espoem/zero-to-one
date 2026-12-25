"""Remembers one plan for each query shape."""

from collections.abc import Mapping
from dataclasses import dataclass, replace
from typing import Literal


@dataclass(frozen=True)
class Entry:
    """A plan and the number of steps that it is expected to need."""

    plan: str
    works: int
    active: bool = False


@dataclass(frozen=True)
class Run:
    """The result of one query. The steps include those of plans that were stopped."""

    plan: str
    how: Literal["planned", "cached", "replanned"]
    steps: int


class PlanCache:
    """A cached plan is given up after `ratio` times the expected steps."""

    def __init__(self, ratio: int = 10) -> None:
        self._ratio = ratio
        self._entries: dict[str, Entry] = {}

    def entry(self, shape: str) -> Entry | None:
        return self._entries.get(shape)

    def clear(self, shape: str) -> None:
        """Creating or dropping an index and a restart empty the cache."""
        self._entries.pop(shape, None)

    def run(self, shape: str, works: Mapping[str, int]) -> Run:
        """`works` holds the steps that each possible plan needs with the present values."""
        old = self._entries.get(shape)
        if old is None or not old.active:
            return self._plan(shape, works)
        limit = self._ratio * old.works
        if works[old.plan] <= limit:
            return Run(old.plan, "cached", works[old.plan])
        self._entries[shape] = replace(old, active=False)
        return self._plan(shape, works, wasted=limit)

    def _plan(self, shape: str, works: Mapping[str, int], wasted: int = 0) -> Run:
        """All plans run side by side, one step each, until the first one is done."""
        plan = min(works, key=works.__getitem__)
        self._remember(shape, Entry(plan, works[plan]))
        steps = wasted + len(works) * works[plan]
        return Run(plan, "replanned" if wasted else "planned", steps)

    def _remember(self, shape: str, new: Entry) -> None:
        old = self._entries.get(shape)
        # invariant: an active plan has needed no more steps than an earlier query allowed
        if old is None:
            self._entries[shape] = new
        elif new.works <= old.works:
            self._entries[shape] = replace(new, active=True)
        else:
            self._entries[shape] = replace(old, works=old.works * 2)
