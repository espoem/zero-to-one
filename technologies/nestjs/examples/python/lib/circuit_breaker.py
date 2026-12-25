"""A circuit breaker for calls to another service."""

from dataclasses import dataclass, replace
from typing import Literal


@dataclass(frozen=True)
class Breaker:
    max_failures: int
    pause: int
    mode: Literal["closed", "open", "probing"] = "closed"
    failures: int = 0
    open_until: int = 0
    epoch: int = 1
    """Grows when the breaker opens and when a probe starts. Older results do not count."""

    def allow(self, now: int) -> tuple["Breaker", bool]:
        """May a call start now? The caller keeps the epoch and gives it to `record`."""
        if self.mode == "closed":
            return self, True
        if self.mode == "probing" or now < self.open_until:
            return self, False
        return replace(self, mode="probing", epoch=self.epoch + 1), True

    def record(self, epoch: int, now: int, *, success: bool) -> "Breaker":
        if epoch != self.epoch:
            return self
        if success:
            return replace(self, mode="closed", failures=0)
        failures = self.failures + 1
        if self.mode == "closed" and failures < self.max_failures:
            return replace(self, failures=failures)
        return replace(
            self, mode="open", failures=failures, open_until=now + self.pause, epoch=epoch + 1
        )
