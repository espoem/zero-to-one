"""Module 01 support: shrink-on-pop dynamic array copy-count harness."""

from __future__ import annotations


class ShrinkingArray:
    """Growable array that records element copies for a configurable shrink threshold."""

    __slots__ = ("cap", "size", "copies", "shrink_at")

    def __init__(self, shrink_at: float) -> None:
        self.cap = 1
        self.size = 0
        self.copies = 0
        self.shrink_at = shrink_at

    def push(self) -> None:
        if self.size == self.cap:
            self.copies += self.size
            self.cap *= 2
        self.size += 1

    def pop(self) -> None:
        self.size -= 1
        if self.cap > 1 and self.size <= self.cap * self.shrink_at:
            self.copies += self.size
            self.cap = max(1, self.cap // 2)
