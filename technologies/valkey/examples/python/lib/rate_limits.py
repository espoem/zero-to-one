class FixedWindow:
    """Counts requests in fixed windows, like `INCREX key EX … ENX UBOUND limit`."""

    def __init__(self, limit: int, length: int) -> None:
        self._limit = limit
        self._length = length
        self._count = 0
        self._ends_at = 0

    def request(self, now: int) -> int:
        """Returns 0 if the request is allowed, otherwise the time to wait."""
        if now >= self._ends_at:
            self._count = 0
            self._ends_at = now + self._length
        if self._count >= self._limit:
            return self._ends_at - now
        self._count += 1
        return 0


class Gcra:
    """The generic cell rate algorithm. It stores one number.

    It allows one request per `interval` on average and up to `burst` at once.
    """

    def __init__(self, interval: int, burst: int) -> None:
        self._interval = interval
        self._burst = burst
        # The theoretical arrival time: when the bucket would be empty again.
        self._arrival = 0

    def request(self, now: int) -> int:
        """Returns 0 if the request is allowed, otherwise the time to wait."""
        following = max(self._arrival, now) + self._interval
        allowed_at = following - self._interval * self._burst
        if now < allowed_at:
            return allowed_at - now
        self._arrival = following
        return 0
