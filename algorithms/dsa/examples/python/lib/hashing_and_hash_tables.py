"""Modules 02-03 markers: head-index queue, list reversal, SWAR popcount,
Robin Hood hashing, and Rabin-Karp substring search."""

from dataclasses import dataclass
from typing import cast


@dataclass(slots=True)
class HashEntry[K, V]:
    key: K
    value: V
    dib: int  # Distance to Initial Bucket


class RobinHoodHashTable[K, V]:
    """Open-addressing hash table with Robin Hood stealing and backward-shift delete."""

    __slots__ = ("_table", "_count", "_max_load_factor")

    def __init__(self, initial_capacity: int = 16) -> None:
        capacity = 1
        while capacity < initial_capacity:
            capacity <<= 1
        self._table: list[HashEntry[K, V] | None] = [None] * capacity
        self._count = 0
        self._max_load_factor = 0.75

    @property
    def size(self) -> int:
        return self._count

    @property
    def capacity(self) -> int:
        return len(self._table)

    def __len__(self) -> int:
        return self._count

    def _hash(self, key: K) -> int:
        # FNV-1a over JavaScript-style UTF-16 code units, as in the TS baseline.
        encoded = str(key).encode("utf-16-be", "surrogatepass")
        h = 2166136261
        for i in range(0, len(encoded), 2):
            code_unit = (encoded[i] << 8) | encoded[i + 1]
            h ^= code_unit
            h = (h * 16777619) & 0xFFFFFFFF
        return h & (len(self._table) - 1)

    def set(self, key: K, value: V) -> None:
        if self._count >= len(self._table) * self._max_load_factor:
            self._resize(len(self._table) * 2)

        mask = len(self._table) - 1
        slot = self._hash(key)
        entry = HashEntry(key, value, 0)

        while True:
            existing = self._table[slot]
            if existing is None:
                self._table[slot] = entry
                self._count += 1
                return
            if existing.key == key:
                existing.value = value
                return
            if entry.dib > existing.dib:
                self._table[slot] = entry
                entry = existing
            slot = (slot + 1) & mask
            entry.dib += 1

    def get(self, key: K) -> V | None:
        mask = len(self._table) - 1
        slot = self._hash(key)
        dib = 0
        while True:
            entry = self._table[slot]
            if entry is None:
                return None
            if entry.key == key:
                return entry.value
            if dib > entry.dib:
                return None
            slot = (slot + 1) & mask
            dib += 1

    def has(self, key: K) -> bool:
        return self.get(key) is not None

    def __contains__(self, key: object) -> bool:
        return self.get(cast(K, key)) is not None

    def delete(self, key: K) -> bool:
        mask = len(self._table) - 1
        slot = self._hash(key)
        dib = 0
        while True:
            entry = self._table[slot]
            if entry is None:
                return False
            if dib > entry.dib:
                return False
            if entry.key == key:
                self._table[slot] = None
                self._count -= 1
                curr = slot
                nxt = (curr + 1) & mask
                while True:
                    candidate = self._table[nxt]
                    if candidate is None or candidate.dib == 0:
                        break
                    self._table[curr] = candidate
                    candidate.dib -= 1
                    self._table[nxt] = None
                    curr = nxt
                    nxt = (curr + 1) & mask
                return True
            slot = (slot + 1) & mask
            dib += 1

    def _resize(self, new_capacity: int) -> None:
        old_table = self._table
        self._table = [None] * new_capacity
        self._count = 0
        for entry in old_table:
            if entry is not None:
                self.set(entry.key, entry.value)


def rabin_karp_search(text: str, pattern: str) -> list[int]:
    """Return every index where ``pattern`` occurs in ``text`` (overlaps included)."""
    matches: list[int] = []
    n = len(text)
    m = len(pattern)
    if m == 0 or n < m:
        return matches

    base = 256
    mod = 1_000_000_007
    power = 1
    for _ in range(m - 1):
        power = (power * base) % mod

    pattern_hash = 0
    text_hash = 0
    for i in range(m):
        pattern_hash = (pattern_hash * base + ord(pattern[i])) % mod
        text_hash = (text_hash * base + ord(text[i])) % mod

    for i in range(n - m + 1):
        if pattern_hash == text_hash and text[i : i + m] == pattern:
            matches.append(i)
        if i < n - m:
            high_term = (ord(text[i]) * power) % mod
            rolled = (text_hash - high_term) % mod
            if rolled < 0:
                rolled += mod
            text_hash = (rolled * base + ord(text[i + m])) % mod

    return matches


rabinKarpSearch = rabin_karp_search
