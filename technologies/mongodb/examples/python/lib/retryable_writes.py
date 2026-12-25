"""A server that recognises repeated writes."""

from dataclasses import dataclass


@dataclass(frozen=True)
class _LastWrite:
    number: int
    result: int


class WriteServer:
    """Runs each numbered write of a session once, however often it arrives."""

    def __init__(self) -> None:
        self.counter = 0
        self._last_writes: dict[str, _LastWrite] = {}

    def increment(self, session: str, number: int, amount: int) -> int:
        """Adds to the counter, or returns the first result of a repeated write."""
        last = self._last_writes.get(session)
        if last and number < last.number:
            raise ValueError("TransactionTooOld")
        if last and number == last.number:
            return last.result
        self.counter += amount
        # invariant: the counter and the record of the write change together
        self._last_writes[session] = _LastWrite(number, self.counter)
        return self.counter
