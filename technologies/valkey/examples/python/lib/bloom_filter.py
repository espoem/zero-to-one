from __future__ import annotations

import math

_MASK = 0xFFFF_FFFF


def _hash(text: str, seed: int) -> int:
    """FNV-1a with a final step that spreads the last characters over all bits."""
    h = seed
    for byte in text.encode():
        h = ((h ^ byte) * 0x01000193) & _MASK
    h = ((h ^ (h >> 16)) * 0x85EBCA6B) & _MASK
    h = ((h ^ (h >> 13)) * 0xC2B2AE35) & _MASK
    return h ^ (h >> 16)


class BloomFilter:
    """Remembers which items were added, without storing them.

    It can say yes by mistake, never no.
    """

    def __init__(self, bits: int, hashes: int) -> None:
        self.bits = bits
        self.hashes = hashes
        self._bytes = bytearray(math.ceil(bits / 8))

    @classmethod
    def sized_for(cls, items: int, error_rate: float) -> BloomFilter:
        """The smallest filter that keeps the rate of false answers for this number of items."""
        bits = math.ceil(-items * math.log(error_rate) / math.log(2) ** 2)
        return cls(bits, max(1, round(bits / items * math.log(2))))

    def add(self, item: str) -> None:
        for position in self._positions(item):
            self._bytes[position >> 3] |= 1 << (position & 7)

    def __contains__(self, item: str) -> bool:
        return all(
            self._bytes[position >> 3] & (1 << (position & 7)) for position in self._positions(item)
        )

    def _positions(self, item: str) -> list[int]:
        """Two hashes are enough: the others are h1 + i * h2."""
        first = _hash(item, 0x811C9DC5)
        second = _hash(item, 0x01000193) | 1
        return [((first + i * second) & _MASK) % self.bits for i in range(self.hashes)]
