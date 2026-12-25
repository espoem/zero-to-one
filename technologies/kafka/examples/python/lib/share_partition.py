from dataclasses import dataclass
from typing import Literal

type State = Literal["available", "acquired", "acknowledged", "archived"]


@dataclass
class Delivery:
    state: State
    count: int = 0
    owner: str | None = None
    locked_until: int = 0


@dataclass(frozen=True)
class Delivered:
    offset: int
    delivery_count: int


class SharePartition:
    """What one share group knows about the records of one partition."""

    def __init__(
        self, delivery_limit: int = 5, lock_duration: int = 30_000, max_locks: int = 2000
    ) -> None:
        self.records: list[Delivery] = []
        self._delivery_limit = delivery_limit
        self._lock_duration = lock_duration
        self._max_locks = max_locks

    def append(self) -> None:
        self.records.append(Delivery(state="available"))

    @property
    def start_offset(self) -> int:
        """Every record before this offset is finished."""
        return next(
            (
                offset
                for offset, record in enumerate(self.records)
                if record.state in ("available", "acquired")
            ),
            len(self.records),
        )

    def acquire(self, member: str, max: int, now: int) -> list[Delivered]:
        """Locks up to `max` available records for one member."""
        self._release_expired(now)
        locked = sum(1 for record in self.records if record.state == "acquired")
        room = min(max, self._max_locks - locked)
        delivered: list[Delivered] = []
        for offset in range(self.start_offset, len(self.records)):
            if len(delivered) >= room:
                break
            record = self.records[offset]
            if record.state != "available":
                continue
            record.state = "acquired"
            record.count += 1
            record.owner = member
            record.locked_until = now + self._lock_duration
            delivered.append(Delivered(offset=offset, delivery_count=record.count))
        return delivered

    def acknowledge(
        self,
        member: str,
        offset: int,
        action: Literal["accept", "release", "reject", "renew"],
        now: int,
    ) -> bool:
        """Returns false if the member no longer holds the lock."""
        self._release_expired(now)
        record = self.records[offset] if 0 <= offset < len(self.records) else None
        if record is None or record.state != "acquired" or record.owner != member:
            return False
        if action == "renew":
            record.locked_until = now + self._lock_duration
        elif action == "accept":
            record.state = "acknowledged"
        elif action == "reject":
            record.state = "archived"
        else:
            self._release(record)
        return True

    def _release_expired(self, now: int) -> None:
        for record in self.records:
            if record.state == "acquired" and record.locked_until <= now:
                self._release(record)

    def _release(self, record: Delivery) -> None:
        record.owner = None
        record.state = "archived" if record.count >= self._delivery_limit else "available"
