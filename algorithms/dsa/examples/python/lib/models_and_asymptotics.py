"""Lower-bound binary search with overflow-safe midpoint."""

from collections.abc import Sequence


def lower_bound(values: Sequence[float], target: float) -> int:
    """Return the first index i in [0, len(values)] with values[i] >= target."""
    left = 0
    right = len(values)
    while left < right:
        mid = left + (right - left) // 2
        if values[mid] < target:
            left = mid + 1
        else:
            right = mid
    return left


# TypeScript marker-name alias for cross-language parity.
lowerBound = lower_bound
