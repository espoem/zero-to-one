class FencedLock:
    """A lock with an expiry time. Every successful request gets a higher token than all before."""

    def __init__(self) -> None:
        self._holder = 0
        self._until = 0
        self._last_token = 0

    def acquire(self, now: int, lifetime: int) -> int | None:
        if self._holder and now < self._until:
            return None
        self._last_token += 1
        self._holder = self._last_token
        self._until = now + lifetime
        return self._last_token

    def release(self, token: int, now: int) -> bool:
        """Only the present holder can release. Returns False for everybody else."""
        if self._holder != token or now >= self._until:
            return False
        self._holder = 0
        return True


class FencedResource[V]:
    """Data that remembers the highest token it has seen and refuses lower ones."""

    def __init__(self) -> None:
        self._highest = 0
        self.value: V | None = None

    def write(self, token: int, value: V) -> bool:
        if token < self._highest:
            return False
        self._highest = token
        self.value = value
        return True
