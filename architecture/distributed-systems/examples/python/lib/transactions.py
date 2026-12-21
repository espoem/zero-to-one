"""Module 09: two-phase commit participants and saga orchestration.

Port of ``examples/lib/transactions.ts`` for the distributed-systems track.
"""

from __future__ import annotations

from collections.abc import Callable, Sequence
from dataclasses import dataclass
from typing import Generic, Literal, TypeVar

ParticipantState = Literal["INIT", "PREPARED", "COMMITTED", "ABORTED"]


class TwoPhaseParticipant:
    """Participant in two-phase commit with a held resource lock."""

    def __init__(self) -> None:
        self.state: ParticipantState = "INIT"
        self.held_lock: str | None = None

    def prepare(self, resource: str, can_commit: bool = True) -> bool:
        if not can_commit:
            self.state = "ABORTED"
            return False
        self.held_lock = resource
        self.state = "PREPARED"
        return True

    def commit(self) -> None:
        if self.state != "PREPARED":
            raise RuntimeError("Cannot commit un-prepared participant")
        self.state = "COMMITTED"
        self.held_lock = None  # Release lock

    def abort(self) -> None:
        self.state = "ABORTED"
        self.held_lock = None  # Release lock


T = TypeVar("T")


@dataclass(frozen=True)
class SagaStep(Generic[T]):
    name: str
    forward: Callable[[T], bool]
    compensate: Callable[[T], None]


@dataclass(frozen=True)
class SagaResult:
    success: bool
    rolled_back: bool


class SagaOrchestrator(Generic[T]):
    """Executes saga steps and compensates applied steps in reverse order on failure."""

    def __init__(self) -> None:
        self._executed_steps: list[SagaStep[T]] = []

    def execute(self, state: T, steps: Sequence[SagaStep[T]]) -> SagaResult:
        for step in steps:
            ok = step.forward(state)
            if ok:
                self._executed_steps.append(step)
            else:
                while self._executed_steps:
                    comp_step = self._executed_steps.pop()
                    comp_step.compensate(state)
                return SagaResult(success=False, rolled_back=True)
        return SagaResult(success=True, rolled_back=False)
