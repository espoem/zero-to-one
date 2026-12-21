"""AsyncOrchestrator implementation for Module 14.

Extracted from the test suite so the same implementation can be exercised by
pytest and referenced by the module pseudocode marker.
"""

from __future__ import annotations

import asyncio
import contextvars
import inspect
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

# ContextVar for distributed trace ID propagation
trace_context: contextvars.ContextVar[str] = contextvars.ContextVar(
    "trace_context", default="untracked"
)


@dataclass(frozen=True, slots=True)
class Task[T, R]:
    task_id: str
    payload: T
    handler: Callable[[T], R]
    timeout_seconds: float = 2.0


@dataclass(frozen=True, slots=True)
class TaskResult[R]:
    task_id: str
    result: R | None
    error: str | None
    trace_id: str


class AsyncOrchestrator:
    def __init__(self, concurrency: int = 3, max_queue_size: int = 10) -> None:
        self.concurrency = concurrency
        self.queue: asyncio.Queue[Task[Any, Any]] = asyncio.Queue(maxsize=max_queue_size)
        self.results: list[TaskResult[Any]] = []

    async def submit(self, task: Task[Any, Any]) -> None:
        """Submit a task to the queue. Blocks if full (Backpressure)."""
        await self.queue.put(task)

    async def _worker(self) -> None:
        while True:
            try:
                task = await self.queue.get()
            except asyncio.CancelledError, asyncio.QueueShutDown:
                break

            current_trace = trace_context.get()
            try:
                async with asyncio.timeout(task.timeout_seconds):
                    if inspect.iscoroutinefunction(task.handler):
                        res = await task.handler(task.payload)
                    else:
                        res = task.handler(task.payload)
                    self.results.append(TaskResult(task.task_id, res, None, current_trace))
            except TimeoutError:
                self.results.append(TaskResult(task.task_id, None, "TimeoutError", current_trace))
            except Exception as exc:
                self.results.append(TaskResult(task.task_id, None, str(exc), current_trace))
            finally:
                self.queue.task_done()

    async def run(self) -> list[TaskResult[Any]]:
        async with asyncio.TaskGroup() as tg:
            workers = [tg.create_task(self._worker()) for _ in range(self.concurrency)]

            # Wait until all submitted tasks have called task_done()
            await self.queue.join()

            # Trigger queue shutdown protocol (Python 3.13+)
            self.queue.shutdown()

            # Cancel remaining idle workers awaiting get()
            for w in workers:
                w.cancel()

        return self.results
