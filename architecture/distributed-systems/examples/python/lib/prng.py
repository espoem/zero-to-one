"""Seeded PRNG (mulberry32), ported bit-for-bit from the TypeScript baseline.

Determinism across platforms is part of the track contract: every simulator in
the distributed-systems track draws randomness from a seeded generator so a
failing seed is a complete bug report.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import TypeVar

_MASK32 = 0xFFFFFFFF

T = TypeVar("T")


def _imul(a: int, b: int) -> int:
    """Emulate JavaScript Math.imul (low 32 bits of the product)."""
    return ((a & _MASK32) * (b & _MASK32)) & _MASK32


class Prng:
    """Mulberry32 PRNG matching the TypeScript ``Prng`` implementation."""

    def __init__(self, seed: int) -> None:
        self.state = seed & _MASK32

    def next(self) -> float:
        """Uniform float in [0, 1)."""
        self.state = (self.state + 0x6D2B79F5) & _MASK32
        t = self.state
        t = _imul(t ^ (t >> 15), t | 1)
        t = (t ^ (t + _imul(t ^ (t >> 7), t | 61))) & _MASK32
        return ((t ^ (t >> 14)) & _MASK32) / 4294967296.0

    def int(self, lo: int, hi: int) -> int:
        """Uniform integer in [lo, hi] inclusive."""
        return lo + int(self.next() * (hi - lo + 1))

    def chance(self, p: float) -> bool:
        return self.next() < p

    def pick(self, xs: Sequence[T]) -> T:
        if len(xs) == 0:
            raise ValueError("pick from empty sequence")
        return xs[self.int(0, len(xs) - 1)]

    def shuffle(self, xs: Sequence[T]) -> list[T]:
        """Fisher-Yates shuffle returning a new list."""
        out = list(xs)
        for i in range(len(out) - 1, 0, -1):
            j = self.int(0, i)
            out[i], out[j] = out[j], out[i]
        return out
