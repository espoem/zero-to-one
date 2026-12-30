"""Runs of a partitioned pipeline with audit, publish and backfill (RUN_PARTITION, BACKFILL)."""

from collections.abc import Callable, Sequence
from dataclasses import dataclass
from typing import Literal

Rows = tuple[str, ...]
Audit = Callable[[Rows], bool]
RunResult = Literal["published", "audit-failed", "failed"]


@dataclass(frozen=True, slots=True)
class PipelineTask:
    """One step. Its output depends only on the interval and on the output of its upstream tasks."""

    name: str
    upstream: tuple[str, ...]
    run: Callable[[int, Rows], Sequence[str]]


class PartitionStore:
    """One table with one partition per data interval. `publish` is the only way to publish."""

    def __init__(self) -> None:
        self._published: dict[int, Rows] = {}
        self._staged: dict[int, Rows] = {}
        self._claimed: set[int] = set()

    def claim(self, interval: int) -> bool:
        """Return False if another run holds the interval."""
        if interval in self._claimed:
            return False
        self._claimed.add(interval)
        return True

    def release(self, interval: int) -> None:
        self._claimed.discard(interval)

    def stage(self, interval: int, rows: Sequence[str]) -> None:
        """Replace the staged output of the interval. No reader sees it."""
        self._staged[interval] = tuple(rows)

    def publish(self, interval: int, audit: Audit) -> bool:
        """Audit the staged output and, if it passes, replace the whole partition in one step."""
        rows = self._staged.get(interval)
        if rows is None or not audit(rows):
            return False
        self._published[interval] = rows
        del self._staged[interval]
        return True

    def read(self, interval: int) -> Rows | None:
        return self._published.get(interval)


def order_tasks(tasks: Sequence[PipelineTask]) -> list[PipelineTask]:
    """Order the tasks so that each one follows its upstream tasks."""
    if len({task.name for task in tasks}) < len(tasks):
        raise ValueError("task names must be unique")
    ordered: list[PipelineTask] = []
    placed: set[str] = set()
    waiting = list(tasks)
    while waiting:
        ready = next((task for task in waiting if placed.issuperset(task.upstream)), None)
        if ready is None:
            raise ValueError("the task graph has a cycle or an unknown upstream task")
        ordered.append(ready)
        placed.add(ready.name)
        waiting.remove(ready)
    return ordered


def compute_partition(tasks: Sequence[PipelineTask], interval: int) -> Rows:
    """Return the output of the tasks that no other task reads, in the order of declaration."""
    outputs: dict[str, Rows] = {}
    for task in order_tasks(tasks):
        inputs = tuple(row for name in task.upstream for row in outputs[name])
        outputs[task.name] = tuple(task.run(interval, inputs))
    read = {name for task in tasks for name in task.upstream}
    return tuple(row for task in tasks if task.name not in read for row in outputs[task.name])


def execute_run(
    store: PartitionStore,
    tasks: Sequence[PipelineTask],
    audit: Audit,
    interval: int,
    attempts: int = 3,
) -> RunResult:
    """Compute, stage, audit and publish. Repeat a failed computation, not a failed audit."""
    if attempts < 1:
        raise ValueError("at least 1 attempt is needed")
    order_tasks(tasks)  # a broken graph is an error of the program, not a failure to retry
    for _ in range(attempts):
        try:
            rows = compute_partition(tasks, interval)
        except Exception:
            continue
        store.stage(interval, rows)
        return "published" if store.publish(interval, audit) else "audit-failed"
    return "failed"


class Backfill:
    """Hands out the intervals of [start, stop), at most `limit` of them at a time."""

    def __init__(
        self,
        store: PartitionStore,
        start: int,
        stop: int,
        limit: int,
        newest_first: bool = False,
    ) -> None:
        if limit < 1:
            raise ValueError("the concurrency limit must be at least 1")
        self._store = store
        self._limit = limit
        self._queued = list(range(start, stop))
        if newest_first:
            self._queued.reverse()
        self._active: list[int] = []

    def running(self) -> tuple[int, ...]:
        return tuple(self._active)

    def start(self) -> int | None:
        """Claim the next queued interval that no other run holds, or return None."""
        if len(self._active) >= self._limit:
            return None
        interval = next((queued for queued in self._queued if self._store.claim(queued)), None)
        if interval is None:
            return None
        self._queued.remove(interval)
        self._active.append(interval)
        return interval

    def finish(self, interval: int) -> None:
        if interval not in self._active:
            return
        self._active.remove(interval)
        self._store.release(interval)


def run_backfill(
    store: PartitionStore,
    tasks: Sequence[PipelineTask],
    audit: Audit,
    backfill: Backfill,
    pick: Callable[[tuple[int, ...]], int] = lambda running: running[0],
) -> dict[int, RunResult]:
    """Run a backfill to its end. `pick` chooses which running interval finishes next.

    An interval that another run holds is skipped: the result has no entry for it.
    On an error, all running intervals are released and the error is raised again.
    """
    order_tasks(tasks)
    results: dict[int, RunResult] = {}
    try:
        while True:
            while backfill.start() is not None:
                pass
            if not backfill.running():
                return results
            interval = pick(backfill.running())
            if interval not in backfill.running():
                raise ValueError(f"interval {interval} is not running")
            results[interval] = execute_run(store, tasks, audit, interval)
            backfill.finish(interval)
    except BaseException:
        for interval in backfill.running():
            backfill.finish(interval)
        raise
