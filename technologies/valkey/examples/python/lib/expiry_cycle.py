from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class CycleResult:
    rounds: int
    expired: int
    hit_limit: bool


class ExpiringKeys:
    """Keys with an expiry time that are removed when somebody reads them or by a cycle."""

    def __init__(self) -> None:
        # Slots like in a hash table. A removed key leaves an empty slot.
        self._slots: list[tuple[str, int] | None] = []
        self._position: dict[str, int] = {}
        self._cursor = 0

    @property
    def stored(self) -> int:
        """Keys in memory, also those that are expired but not removed yet."""
        return len(self._position)

    def set(self, key: str, expires_at: int) -> None:
        known = self._position.get(key)
        if known is not None:
            self._slots[known] = (key, expires_at)
            return
        self._position[key] = len(self._slots)
        self._slots.append((key, expires_at))

    def has(self, key: str, now: int) -> bool:
        """Expiry on access: an expired key is never visible, whether it is stored or not."""
        position = self._position.get(key)
        entry = None if position is None else self._slots[position]
        if entry is None:
            return False
        if now <= entry[1]:
            return True
        self._remove(key)
        return False

    def cycle(
        self, now: int, keys_per_round: int = 20, acceptable_stale: int = 10, max_rounds: int = 16
    ) -> CycleResult:
        """Expiry in the background: goes on where the last cycle stopped.

        A round looks at `keys_per_round` keys. The cycle goes on while a larger share than
        `acceptable_stale` percent was expired. `max_rounds` stands for the time limit.
        """
        expired = 0
        # invariant: expired keys were removed in this cycle, and no key before its time
        for rounds in range(1, max_rounds + 1):
            sampled = 0
            found = 0
            done = not self._slots
            while sampled < keys_per_round and not done:
                entry = self._slots[self._cursor]
                if entry is not None:
                    sampled += 1
                    if now > entry[1]:
                        self._remove(entry[0])
                        found += 1
                self._cursor = (self._cursor + 1) % len(self._slots)
                done = self._cursor == 0
            expired += found
            if done or found * 100 <= acceptable_stale * sampled:
                return CycleResult(rounds, expired, False)
        return CycleResult(max_rounds, expired, True)

    def _remove(self, key: str) -> None:
        position = self._position.pop(key, None)
        if position is not None:
            self._slots[position] = None
