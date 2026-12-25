import math
from collections.abc import Callable
from dataclasses import dataclass
from typing import Literal

type Random = Callable[[], float]
type Policy = Literal["lru", "lfu"]

NEW_KEY_FREQUENCY = 5


class EvictionPool:
    """The best keys to evict that were seen so far, with the best one last."""

    def __init__(self, capacity: int = 16) -> None:
        self._entries: list[tuple[str, float]] = []
        self._capacity = capacity

    def offer(self, key: str, score: float) -> None:
        """A higher score means a better key to evict. A full pool drops its worst entry."""
        index = next(
            (i for i, entry in enumerate(self._entries) if entry[1] >= score), len(self._entries)
        )
        if len(self._entries) == self._capacity:
            if index == 0:
                return
            self._entries.pop(0)
            index -= 1
        self._entries.insert(index, (key, score))

    def take(self, exists: Callable[[str], bool]) -> str | None:
        """Takes the best key that still exists and drops the others that it meets."""
        while self._entries:
            key, _ = self._entries.pop()
            if exists(key):
                return key
        return None


def touch_frequency(counter: int, random: Random, log_factor: int = 10) -> int:
    """Counts one access. The higher the counter, the less likely it grows. It ends at 255."""
    if counter == 255:
        return counter
    above_start = max(0, counter - NEW_KEY_FREQUENCY)
    return counter + 1 if random() < 1 / (above_start * log_factor + 1) else counter


def decay_frequency(counter: int, minutes: float, decay_time: int = 1) -> int:
    """Takes one off for each full decay period without access."""
    return counter if decay_time == 0 else max(0, counter - math.floor(minutes / decay_time))


@dataclass(slots=True)
class _Entry[V]:
    value: V
    last_access: float
    """Seconds."""
    frequency: int
    position: int


class SampledCache[V]:
    """A cache that evicts like the server: from a few random keys and a pool of earlier ones."""

    def __init__(
        self,
        capacity: int,
        random: Random,
        now: Callable[[], float],
        policy: Policy = "lru",
        samples: int = 5,
    ) -> None:
        self._entries: dict[str, _Entry[V]] = {}
        # All keys in no particular order, so that a random one can be read in one step.
        self._keys: list[str] = []
        self._pool = EvictionPool()
        self._capacity = capacity
        self._random = random
        self._now = now
        self._policy = policy
        self._samples = samples

    def __len__(self) -> int:
        return len(self._keys)

    def __contains__(self, key: str) -> bool:
        return key in self._entries

    def get(self, key: str) -> V | None:
        entry = self._entries.get(key)
        if entry is None:
            return None
        self._touch(entry)
        return entry.value

    def set(self, key: str, value: V) -> str | None:
        """Returns the evicted key, if there was one."""
        entry = self._entries.get(key)
        if entry is not None:
            entry.value = value
            self._touch(entry)
            return None
        evicted = self._evict() if len(self) == self._capacity else None
        self._entries[key] = _Entry(value, self._now(), NEW_KEY_FREQUENCY, len(self._keys))
        self._keys.append(key)
        return evicted

    def delete(self, key: str) -> bool:
        entry = self._entries.pop(key, None)
        if entry is None:
            return False
        last = self._keys.pop()
        if last != key:
            self._keys[entry.position] = last
            self._entries[last].position = entry.position
        return True

    def _touch(self, entry: _Entry[V]) -> None:
        entry.frequency = touch_frequency(self._frequency(entry), self._random)
        entry.last_access = self._now()

    def _frequency(self, entry: _Entry[V]) -> int:
        return decay_frequency(entry.frequency, (self._now() - entry.last_access) / 60)

    def _score(self, entry: _Entry[V]) -> float:
        if self._policy == "lru":
            return self._now() - entry.last_access
        return 255 - self._frequency(entry)

    def _evict(self) -> str | None:
        victim: str | None = None
        # invariant: every key in the pool was in the cache when it was sampled
        while victim is None and self._keys:
            for _ in range(self._samples):
                key = self._keys[math.floor(self._random() * len(self))]
                self._pool.offer(key, self._score(self._entries[key]))
            victim = self._pool.take(lambda key: key in self)
        if victim is not None:
            self.delete(victim)
        return victim
