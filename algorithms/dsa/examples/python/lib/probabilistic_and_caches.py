"""Module 13: probabilistic data structures and caches Python equivalents.

Mirrors the requested markers of ``examples/lib/probabilistic-and-caches.ts``:
``BloomFilter``, ``LRUCache``, and ``reservoirSample``.
"""

import math
import random
from collections.abc import Callable, Sequence
from typing import cast


def fnv1a(text: str, seed: int = 0x811C9DC5) -> int:
    """32-bit FNV-1a over UTF-16 code units, matching JS charCodeAt."""
    hash_value = seed & 0xFFFFFFFF
    encoded = text.encode("utf-16-le", "surrogatepass")
    for i in range(0, len(encoded), 2):
        code_unit = encoded[i] | (encoded[i + 1] << 8)
        hash_value ^= code_unit
        hash_value = (hash_value * 0x01000193) & 0xFFFFFFFF
    return hash_value


class BloomFilter:
    """Bloom filter using the Kirsch-Mitzenmacher 2-hash construction."""

    def __init__(self, size_bits: int, num_hashes: int) -> None:
        if size_bits <= 0:
            raise ValueError("size_bits must be positive")
        if num_hashes <= 0:
            raise ValueError("num_hashes must be positive")
        self.m = size_bits
        self.k = num_hashes
        self._bits = bytearray(math.ceil(size_bits / 8))

    def _indices(self, item: str) -> list[int]:
        h1 = fnv1a(item, 0x811C9DC5)
        h2 = fnv1a(item, 0x9E3779B9)
        return [((h1 + i * h2) & 0xFFFFFFFF) % self.m for i in range(self.k)]

    def add(self, item: str) -> None:
        for bit_idx in self._indices(item):
            byte_idx = bit_idx // 8
            bit_offset = bit_idx % 8
            self._bits[byte_idx] |= 1 << bit_offset

    def has(self, item: str) -> bool:
        for bit_idx in self._indices(item):
            byte_idx = bit_idx // 8
            bit_offset = bit_idx % 8
            if self._bits[byte_idx] & (1 << bit_offset) == 0:
                return False
        return True


class _DNode[K, V]:
    __slots__ = ("key", "val", "prev", "next")

    key: K
    val: V
    prev: _DNode[K, V] | None
    next: _DNode[K, V] | None

    def __init__(self, key: K, val: V) -> None:
        self.key = key
        self.val = val
        self.prev = None
        self.next = None


class LRUCache[K, V]:
    """O(1) LRU cache using a hash map plus doubly linked list sentinels."""

    def __init__(self, capacity: int) -> None:
        if capacity <= 0:
            raise ValueError("capacity must be positive")
        self._capacity = capacity
        self._map: dict[K, _DNode[K, V]] = {}
        self._head: _DNode[K, V] = _DNode(cast(K, None), cast(V, None))
        self._tail: _DNode[K, V] = _DNode(cast(K, None), cast(V, None))
        self._head.next = self._tail
        self._tail.prev = self._head

    def _remove_node(self, node: _DNode[K, V]) -> None:
        assert node.prev is not None and node.next is not None
        node.prev.next = node.next
        node.next.prev = node.prev

    def _insert_at_head(self, node: _DNode[K, V]) -> None:
        assert self._head.next is not None
        node.next = self._head.next
        node.prev = self._head
        self._head.next.prev = node
        self._head.next = node

    def get(self, key: K) -> V | None:
        node = self._map.get(key)
        if node is None:
            return None
        self._remove_node(node)
        self._insert_at_head(node)
        return node.val

    def put(self, key: K, val: V) -> None:
        existing = self._map.get(key)
        if existing is not None:
            existing.val = val
            self._remove_node(existing)
            self._insert_at_head(existing)
            return

        if len(self._map) >= self._capacity:
            lru = self._tail.prev
            assert lru is not None
            self._remove_node(lru)
            del self._map[lru.key]

        new_node = _DNode(key, val)
        self._insert_at_head(new_node)
        self._map[key] = new_node

    @property
    def size(self) -> int:
        return len(self._map)


def reservoir_sample[T](
    stream: Sequence[T],
    k: int,
    random_fn: Callable[[], float] | None = None,
) -> list[T]:
    """Choose k items uniformly from a stream without replacement."""
    if k < 0:
        raise ValueError("k must be non-negative")
    if len(stream) <= k:
        return list(stream)

    rng = random.random if random_fn is None else random_fn
    reservoir = list(stream[:k])
    for i in range(k, len(stream)):
        j = math.floor(rng() * (i + 1))
        if j < k:
            reservoir[j] = stream[i]
    return reservoir
