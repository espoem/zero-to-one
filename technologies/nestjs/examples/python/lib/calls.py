"""The open calls of a client that shares one connection."""

from dataclasses import dataclass, field


@dataclass
class Calls:
    last_id: int = 0
    waiting: set[int] = field(default_factory=set)

    def begin(self) -> int:
        """The ID travels with the request, and the answer brings it back."""
        self.last_id += 1
        self.waiting.add(self.last_id)
        return self.last_id

    def finish(self, call: int) -> bool:
        """An answer or a timeout. False means: the call has ended before, ignore the answer."""
        if call not in self.waiting:
            return False
        self.waiting.remove(call)
        return True

    def disconnect(self) -> set[int]:
        """The connection is gone. All returned calls end with an error."""
        lost, self.waiting = self.waiting, set()
        return lost
