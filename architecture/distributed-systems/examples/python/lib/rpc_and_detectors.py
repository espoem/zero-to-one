"""Module 02 support: idempotent RPC dedupe, jitter backoff and phi failure detector."""

from __future__ import annotations

import math
import random
from collections.abc import Callable
from dataclasses import dataclass
from typing import Literal, cast


@dataclass(slots=True)
class DedupeRecord[T]:
    seq_num: int
    status: Literal["IN_FLIGHT", "COMPLETED"]
    response: T | None = None


@dataclass(frozen=True, slots=True)
class RpcExecution[T]:
    res: T
    replayed: bool


class IdempotentRpcServer[Req, Res]:
    """Server-side idempotency table deduplicating retried requests by (client, seq)."""

    def __init__(self, handler: Callable[[Req], Res]) -> None:
        self._client_tables: dict[str, dict[int, DedupeRecord[Res]]] = {}
        self._execution_count = 0
        self._handler = handler

    def execute(self, client_id: str, seq_num: int, req: Req) -> RpcExecution[Res]:
        table = self._client_tables.setdefault(client_id, {})
        record = table.get(seq_num)
        if record is not None:
            if record.status == "COMPLETED":
                return RpcExecution(cast(Res, record.response), True)
            raise RuntimeError(f"RPC {client_id}:{seq_num} is currently in flight")
        table[seq_num] = DedupeRecord[Res](seq_num=seq_num, status="IN_FLIGHT")
        self._execution_count += 1
        res = self._handler(req)
        table[seq_num] = DedupeRecord[Res](
            seq_num=seq_num,
            status="COMPLETED",
            response=res,
        )
        return RpcExecution(res, False)

    @property
    def total_executions(self) -> int:
        return self._execution_count


def full_jitter_backoff(
    attempt: int,
    base_ms: int = 100,
    cap_ms: int = 5000,
    random_fn: Callable[[], float] | None = None,
) -> int:
    if random_fn is None:
        random_fn = random.random
    max_wait = min(cap_ms, base_ms * (2.0**attempt))
    return int(math.floor(random_fn() * max_wait))


def decorrelated_jitter_backoff(
    prev_sleep_ms: int,
    base_ms: int = 100,
    cap_ms: int = 5000,
    random_fn: Callable[[], float] | None = None,
) -> int:
    if random_fn is None:
        random_fn = random.random
    ceiling = min(cap_ms, prev_sleep_ms * 3)
    sleep = base_ms + random_fn() * (ceiling - base_ms)
    return int(math.floor(min(cap_ms, sleep)))


class PhiAccrualFailureDetector:
    """Simplified Phi-Accrual detector: phi = -log10(P_later(delta_t))."""

    def __init__(self, window_size: int = 20) -> None:
        self._intervals: list[float] = []
        self._last_heartbeat: float | None = None
        self._window_size = window_size

    def heartbeat(self, timestamp_ms: float) -> None:
        if self._last_heartbeat is not None:
            delta = timestamp_ms - self._last_heartbeat
            self._intervals.append(delta)
            if len(self._intervals) > self._window_size:
                self._intervals.pop(0)
        self._last_heartbeat = timestamp_ms

    def phi(self, now_ms: float) -> float:
        if self._last_heartbeat is None or len(self._intervals) < 2:
            return 0.0
        delta = now_ms - self._last_heartbeat
        mean = sum(self._intervals) / len(self._intervals)
        variance = sum((d - mean) ** 2 for d in self._intervals) / len(self._intervals)
        std_dev = max(10.0, math.sqrt(variance))
        z = (delta - mean) / std_dev
        if z <= 0:
            return 0.0
        if z > 8:
            log10_p = -((z * z) / 2.0) * (1.0 / math.log(10.0)) - math.log10(
                z * math.sqrt(2.0 * math.pi)
            )
            return min(16.0, -log10_p)
        t = 1.0 / (1.0 + 0.2316419 * z)
        poly = t * (
            0.31938153
            + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429)))
        )
        p_later = (1.0 / math.sqrt(2.0 * math.pi)) * math.exp(-0.5 * z * z) * poly
        phi = -math.log10(max(1e-16, p_later))
        return min(16.0, phi)
