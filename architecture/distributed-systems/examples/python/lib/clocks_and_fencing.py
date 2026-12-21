"""Module 03: Lamport/vector clocks and fencing tokens.

Port of ``examples/lib/clocks-and-fencing.ts`` for the distributed-systems
track.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

CausalRelation = Literal["LESS", "GREATER", "EQUAL", "CONCURRENT"]


class LamportClock:
    """Lamport logical clock."""

    def __init__(self) -> None:
        self._time = 0

    def tick(self) -> int:
        self._time += 1
        return self._time

    def update(self, received_time: int) -> int:
        self._time = max(self._time, received_time) + 1
        return self._time

    def get_time(self) -> int:
        return self._time


class VectorClock:
    """Vector clock with causal relation comparison."""

    def __init__(self, node_id: int, num_nodes: int) -> None:
        self.node_id = node_id
        self.vector: list[int] = [0] * num_nodes

    def tick(self) -> None:
        self.vector[self.node_id] += 1

    def update(self, received: list[int]) -> None:
        for i in range(len(self.vector)):
            self.vector[i] = max(self.vector[i], received[i] if i < len(received) else 0)
        self.vector[self.node_id] += 1

    @staticmethod
    def compare(v1: list[int], v2: list[int]) -> CausalRelation:
        has_less = False
        has_greater = False
        for i in range(len(v1)):
            a = v1[i] if i < len(v1) else 0
            b = v2[i] if i < len(v2) else 0
            if a < b:
                has_less = True
            if a > b:
                has_greater = True
        if not has_less and not has_greater:
            return "EQUAL"
        if has_less and not has_greater:
            return "LESS"
        if has_greater and not has_less:
            return "GREATER"
        return "CONCURRENT"


@dataclass(frozen=True)
class WriteResult:
    success: bool
    error: str | None = None


class FencedStorage:
    """Storage-enforced fencing token store."""

    def __init__(self) -> None:
        self._highest_token = 0
        self._data: str | None = None

    def write(self, token: int, value: str) -> WriteResult:
        if token < self._highest_token:
            return WriteResult(
                success=False,
                error=f"Fencing token {token} expired; highest token seen is {self._highest_token}",
            )
        self._highest_token = token
        self._data = value
        return WriteResult(success=True)

    def read(self) -> str | None:
        return self._data
