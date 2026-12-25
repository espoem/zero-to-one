"""An outbox with leases, and a consumer with an inbox."""

from dataclasses import dataclass, replace
from typing import Literal


@dataclass(frozen=True)
class OutboxRow:
    state: Literal["waiting", "leased", "done"] = "waiting"
    token: int = 0
    """Grows with each claim. Only the owner of the newest token may write the result."""
    lease_ends: int = 0


@dataclass(frozen=True)
class Consumer:
    inbox: frozenset[int] = frozenset()
    """The IDs of all messages that it has processed."""
    effects: int = 0


def claim(row: OutboxRow, now: int, lease: int) -> OutboxRow | None:
    """A relay takes the message for a while. The result is None if somebody else has it."""
    if row.state == "done" or (row.state == "leased" and now < row.lease_ends):
        return None
    return OutboxRow("leased", row.token + 1, now + lease)


def settle(row: OutboxRow, token: int, *, delivered: bool) -> OutboxRow:
    """A relay reports the result of the delivery. Reports of an old claim change nothing."""
    if row.state != "leased" or row.token != token:
        return row
    return replace(row, state="done" if delivered else "waiting")


def consume(consumer: Consumer, message: int) -> Consumer:
    """The inbox entry and the effect are written in one transaction."""
    if message in consumer.inbox:
        return consumer
    return Consumer(consumer.inbox | {message}, consumer.effects + 1)
