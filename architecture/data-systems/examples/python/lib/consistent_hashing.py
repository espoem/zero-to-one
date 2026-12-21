"""Consistent hashing ring with virtual nodes and avalanche mixing (Module 08)."""

from __future__ import annotations


def _i32(value: int) -> int:
    value &= 0xFFFFFFFF
    return value - 0x100000000 if value >= 0x80000000 else value


def _u32(value: int) -> int:
    return value & 0xFFFFFFFF


def _ushr(value: int, shift: int) -> int:
    return _u32(value) >> shift


def _imul(a: int, b: int) -> int:
    return _i32((a & 0xFFFFFFFF) * (b & 0xFFFFFFFF))


def _js_code_units(text: str) -> list[int]:
    raw = text.encode("utf-16-le")
    return [raw[i] | (raw[i + 1] << 8) for i in range(0, len(raw), 2)]


class ConsistentHashRing:
    """Sorted FNV-1a ring with per-node virtual nodes."""

    def __init__(self, vnodes: int = 50) -> None:
        self.vnodes = vnodes
        self._ring: list[tuple[int, str]] = []

    def hash(self, text: str) -> int:
        h = 0x811C9DC5
        for unit in _js_code_units(text):
            h = _i32(h ^ unit)
            h = _imul(h, 0x01000193)
        h = _i32(h ^ _ushr(h, 16))
        h = _imul(h, 0x85EBCA6B)
        h = _i32(h ^ _ushr(h, 13))
        h = _imul(h, 0xC2B2AE35)
        h = _i32(h ^ _ushr(h, 16))
        return _u32(h)

    def add_node(self, node: str) -> None:
        for index in range(self.vnodes):
            vnode_key = f"{node}#vn{index}"
            self._ring.append((self.hash(vnode_key), node))
        self._ring.sort(key=lambda item: item[0])

    def remove_node(self, node: str) -> None:
        self._ring = [item for item in self._ring if item[1] != node]

    def get_node(self, key: str) -> str:
        if not self._ring:
            raise RuntimeError("Ring is empty")

        key_hash = self.hash(key)
        left = 0
        right = len(self._ring) - 1
        result_idx = 0

        if key_hash > self._ring[right][0]:
            return self._ring[0][1]

        while left <= right:
            mid = (left + right) >> 1
            if self._ring[mid][0] >= key_hash:
                result_idx = mid
                right = mid - 1
            else:
                left = mid + 1

        return self._ring[result_idx][1]
