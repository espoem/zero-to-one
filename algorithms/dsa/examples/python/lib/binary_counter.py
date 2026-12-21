"""Module 01 support: binary counter and popcount amortization helpers."""

from __future__ import annotations


def popcount(x: int) -> int:
    """Count set bits in a non-negative integer without 32-bit wrapping."""
    count = 0
    value = x
    while value > 0:
        count += value % 2
        value //= 2
    return count


class BinaryCounter:
    """Bit array whose increment/decrement cost equals the number of flipped bits."""

    __slots__ = ("bits",)

    def __init__(self, width: int) -> None:
        self.bits: list[int] = [0] * width

    def increment(self) -> int:
        i = 0
        flips = 0
        while i < len(self.bits) and self.bits[i] == 1:
            self.bits[i] = 0
            flips += 1
            i += 1
        if i < len(self.bits):
            self.bits[i] = 1
            flips += 1
        return flips

    def decrement(self) -> int:
        i = 0
        flips = 0
        while i < len(self.bits) and self.bits[i] == 0:
            self.bits[i] = 1
            flips += 1
            i += 1
        if i < len(self.bits):
            self.bits[i] = 0
            flips += 1
        return flips

    @property
    def ones(self) -> int:
        return sum(self.bits)
