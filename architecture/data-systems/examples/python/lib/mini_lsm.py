"""Mini LSM-tree with memtable, SSTables, Bloom filters and compaction (Module 02)."""

from __future__ import annotations

from dataclasses import dataclass


def _i32(value: int) -> int:
    value &= 0xFFFFFFFF
    return value - 0x100000000 if value >= 0x80000000 else value


def _imul(a: int, b: int) -> int:
    return _i32((a & 0xFFFFFFFF) * (b & 0xFFFFFFFF))


def _js_code_units(text: str) -> list[int]:
    raw = text.encode("utf-16-le")
    return [raw[i] | (raw[i + 1] << 8) for i in range(0, len(raw), 2)]


class SimpleBloomFilter:
    """Two-hash Bloom filter mirroring the JavaScript 32-bit hash arithmetic."""

    def __init__(self, size: int = 256) -> None:
        self.size = size
        self.bits = bytearray((size + 7) // 8)

    def _hash1(self, text: str) -> int:
        h = 0x811C9DC5
        for unit in _js_code_units(text):
            h = _i32(h ^ unit)
            h = _imul(h, 0x01000193)
        return abs(h) % self.size

    def _hash2(self, text: str) -> int:
        h = 5381
        for unit in _js_code_units(text):
            h = _i32((h << 5) + h + unit)
        return abs(h) % self.size

    def add(self, key: str) -> None:
        h1 = self._hash1(key)
        h2 = self._hash2(key)
        self.bits[h1 >> 3] |= 1 << (h1 & 7)
        self.bits[h2 >> 3] |= 1 << (h2 & 7)

    def might_contain(self, key: str) -> bool:
        h1 = self._hash1(key)
        h2 = self._hash2(key)
        bit1 = (self.bits[h1 >> 3] & (1 << (h1 & 7))) != 0
        bit2 = (self.bits[h2 >> 3] & (1 << (h2 & 7))) != 0
        return bit1 and bit2


@dataclass(frozen=True)
class SSTableEntry:
    key: str
    value: str | None


@dataclass
class SSTable:
    entries: list[SSTableEntry]
    filter: SimpleBloomFilter


class MiniLSM:
    """Memtable-backed LSM store that flushes sorted SSTables and compacts them."""

    def __init__(self, memtable_threshold: int = 5) -> None:
        self.memtable_threshold = memtable_threshold
        self.memtable: dict[str, str | None] = {}
        self.sstables: list[SSTable] = []

    def put(self, key: str, value: str) -> None:
        self.memtable[key] = value
        self._check_flush()

    def delete(self, key: str) -> None:
        self.memtable[key] = None
        self._check_flush()

    def _check_flush(self) -> None:
        if len(self.memtable) >= self.memtable_threshold:
            self.flush()

    def flush(self) -> None:
        if not self.memtable:
            return

        sorted_entries = [
            SSTableEntry(key=key, value=value)
            for key, value in sorted(self.memtable.items(), key=lambda item: item[0])
        ]
        bloom = SimpleBloomFilter()
        for entry in sorted_entries:
            bloom.add(entry.key)

        self.sstables.insert(0, SSTable(entries=sorted_entries, filter=bloom))
        self.memtable.clear()

    def get(self, key: str) -> str | None:
        if key in self.memtable:
            return self.memtable[key]

        for sstable in self.sstables:
            if not sstable.filter.might_contain(key):
                continue
            left = 0
            right = len(sstable.entries) - 1
            while left <= right:
                mid = (left + right) >> 1
                entry = sstable.entries[mid]
                if key == entry.key:
                    return entry.value
                if key < entry.key:
                    right = mid - 1
                else:
                    left = mid + 1
        return None

    def compact(self) -> None:
        if len(self.sstables) < 2:
            return

        merged: dict[str, str | None] = {}
        for sstable in reversed(self.sstables):
            for entry in sstable.entries:
                merged[entry.key] = entry.value

        compacted_entries: list[SSTableEntry] = []
        bloom = SimpleBloomFilter()
        for key, value in sorted(merged.items(), key=lambda item: item[0]):
            if value is not None:
                compacted_entries.append(SSTableEntry(key=key, value=value))
                bloom.add(key)

        self.sstables = [SSTable(entries=compacted_entries, filter=bloom)]
