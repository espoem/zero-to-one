"""Module 04: Wing-Gong linearizability checker for a register model.

Port of ``examples/lib/linearizability-checker.ts`` for the
distributed-systems track.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from typing import Literal

OpType = Literal["read", "write"]


@dataclass(frozen=True)
class Operation:
    id: int
    type: OpType
    val: int
    inv: int  # invocation timestamp
    res: int  # response timestamp


@dataclass(frozen=True)
class StepResult:
    valid: bool
    next_state: int


class RegisterModel:
    """Single register with initial value 0; write(x) sets state, read() checks it."""

    @staticmethod
    def step(state: int, op: Operation) -> StepResult:
        if op.type == "write":
            return StepResult(valid=True, next_state=op.val)
        if op.type == "read":
            return StepResult(valid=state == op.val, next_state=state)
        return StepResult(valid=False, next_state=state)


def check_linearizability(history: Sequence[Operation], initial_val: int = 0) -> bool:
    """Return True iff ``history`` is linearizable under ``RegisterModel``."""
    ops = sorted(history, key=lambda op: op.inv)
    memo: set[str] = set()

    def search(remaining: list[Operation], current_state: int) -> bool:
        if not remaining:
            return True
        key = f"{','.join(str(o.id) for o in remaining)}:{current_state}"
        if key in memo:
            return False
        min_res = min(op.res for op in remaining)
        for i, candidate in enumerate(remaining):
            if candidate.inv <= min_res:
                step = RegisterModel.step(current_state, candidate)
                if step.valid:
                    next_remaining = remaining[:i] + remaining[i + 1 :]
                    if search(next_remaining, step.next_state):
                        return True
        memo.add(key)
        return False

    return search(ops, initial_val)
