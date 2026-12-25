"""A limit for the number of requests with one stored number per client."""

from typing import NamedTuple


class Rate(NamedTuple):
    """One request per `interval` on average, and `burst` requests at once after a quiet time."""

    interval: float
    burst: int


def take(free: float, now: float, rate: Rate) -> tuple[float, float]:
    """Decides about one request. `free` is the moment when everything used so far is paid back.

    Returns the new moment and how long the client has to wait. A wait of 0 means yes.
    """
    start = max(free, now)
    wait = start - now - (rate.burst - 1) * rate.interval
    if wait > 0:
        return free, wait
    return start + rate.interval, 0
