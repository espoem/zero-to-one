from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class KeyedEvent:
    key: str
    sequence: int


@dataclass(slots=True)
class _Waiting:
    events: list[KeyedEvent]
    attempts: int


class KeyedRetry:
    """Lets the events of other keys pass while a failed event waits for its next attempt.

    Later events of the same key wait behind it, so that each key keeps its order.
    """

    def __init__(self, max_attempts: int) -> None:
        self._waiting: dict[str, _Waiting] = {}
        self._max_attempts = max_attempts

    def admit(self, event: KeyedEvent) -> bool:
        """May this new event be handled now? If not, it waits behind the others of its key."""
        waiting = self._waiting.get(event.key)
        if waiting is None:
            return True
        waiting.events.append(event)
        return False

    def failed(self, event: KeyedEvent) -> None:
        """The first attempt failed for an event that was admitted."""
        self._waiting[event.key] = _Waiting(events=[event], attempts=1)

    def due(self, key: str) -> KeyedEvent | None:
        """The event of this key to try next, or `None` if none waits or a person must decide."""
        waiting = self._waiting.get(key)
        if waiting is None or waiting.attempts >= self._max_attempts:
            return None
        return waiting.events[0]

    def retried(self, key: str, succeeded: bool) -> None:
        """Reports the result of trying `due(key)`."""
        waiting = self._waiting.get(key)
        if waiting is None or waiting.attempts >= self._max_attempts:
            return
        if succeeded:
            self._remove_first(key)
        else:
            waiting.attempts += 1

    def resume(self, key: str) -> None:
        """A person repaired the cause: the first event may be tried again."""
        waiting = self._waiting.get(key)
        if waiting is not None:
            waiting.attempts = 0

    def skip(self, key: str) -> KeyedEvent | None:
        """A person gives up the first event. Returns it for the dead-letter topic."""
        waiting = self._waiting.get(key)
        first = waiting.events[0] if waiting is not None else None
        self._remove_first(key)
        return first

    def waiting_for(self, key: str) -> int:
        waiting = self._waiting.get(key)
        return len(waiting.events) if waiting is not None else 0

    def _remove_first(self, key: str) -> None:
        waiting = self._waiting.get(key)
        if waiting is None:
            return
        waiting.events.pop(0)
        waiting.attempts = 0
        if not waiting.events:
            del self._waiting[key]
