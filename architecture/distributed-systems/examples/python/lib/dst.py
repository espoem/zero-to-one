"""Module 12: deterministic simulation testing primitives.

Port of ``examples/lib/dst.ts`` for the distributed-systems track.
"""

from __future__ import annotations

import math
from dataclasses import dataclass


class DeterministicRNG:
    """Linear congruential generator (Numerical Recipes parameters)."""

    def __init__(self, seed: int) -> None:
        self._state = seed & 0xFFFFFFFF

    def next(self) -> float:
        self._state = (1664525 * self._state + 1013904223) & 0xFFFFFFFF
        return self._state / 4294967296.0

    def next_int(self, min: int, max: int) -> int:
        return int(math.floor(min + self.next() * (max - min + 1)))


@dataclass(frozen=True)
class SimEvent:
    time_ms: int
    from_node: str
    to_node: str
    payload: str


class DeterministicNetworkSim:
    """Single-threaded event-driven network simulator with seeded packet drops."""

    def __init__(self, seed: int, drop_probability: float = 0.2) -> None:
        self._rng = DeterministicRNG(seed)
        self._current_time = 0
        self._event_queue: list[SimEvent] = []
        self.delivered_trace: list[str] = []
        self._drop_probability = drop_probability

    def send(self, from_node: str, to_node: str, payload: str) -> None:
        if self._rng.next() < self._drop_probability:
            return  # packet dropped
        delay = self._rng.next_int(1, 50)
        deliver_time = self._current_time + delay
        self._event_queue.append(
            SimEvent(
                time_ms=deliver_time,
                from_node=from_node,
                to_node=to_node,
                payload=payload,
            )
        )
        self._event_queue.sort(key=lambda event: event.time_ms)

    def step(self) -> bool:
        if not self._event_queue:
            return False
        evt = self._event_queue.pop(0)
        self._current_time = evt.time_ms
        self.delivered_trace.append(
            f"[{evt.time_ms}ms] {evt.from_node}->{evt.to_node}: {evt.payload}"
        )
        return True

    def run_until_empty(self) -> None:
        while self.step():
            pass
