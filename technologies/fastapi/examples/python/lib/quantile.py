"""Percentiles from the buckets of a histogram."""

from bisect import bisect_left
from collections.abc import Sequence
from math import ceil


def histogram(bounds: Sequence[float], values: Sequence[float]) -> list[int]:
    """Counts values in buckets. Bucket i holds values up to `bounds[i]`; the last one the rest."""
    counts = [0] * (len(bounds) + 1)
    for value in values:
        counts[bisect_left(bounds, value)] += 1
    return counts


def quantile(bounds: Sequence[float], counts: Sequence[int], percent: int) -> float | None:
    """Estimates the value below which `percent` of all values lie.

    The result is in the right bucket. For the last bucket, it is the last bound, because the
    bucket has no end.
    """
    total = sum(counts)
    if total == 0:
        return None
    rank = max(1, ceil(percent * total / 100))
    before = 0
    low: float = 0
    for high, count in zip(bounds, counts, strict=False):
        if before + count >= rank:
            return low + (high - low) * (rank - before) / count
        before += count
        low = high
    return low
