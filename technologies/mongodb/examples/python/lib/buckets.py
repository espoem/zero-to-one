"""Stores a long list as documents with a limited number of items each."""

from dataclasses import dataclass


@dataclass(frozen=True)
class Bucket[T]:
    """One document with a part of the list."""

    key: str
    count: int = 0
    items: tuple[T, ...] = ()


class BucketStore[T]:
    """A collection of buckets with the same limit."""

    def __init__(self, limit: int) -> None:
        self._limit = limit
        self._buckets: list[Bucket[T]] = []

    def buckets_of(self, key: str) -> list[Bucket[T]]:
        """The documents of one list, oldest first."""
        return [bucket for bucket in self._buckets if bucket.key == key]

    def append(self, key: str, item: T) -> None:
        """One update with the filter `{ key, count: { $lt: limit } }` and `upsert: true`."""
        for at, old in enumerate(self._buckets):
            if old.key == key and old.count < self._limit:
                break
        else:
            at, old = len(self._buckets), Bucket(key)
        # invariant: count is the number of items, and it is never above the limit
        self._buckets[at : at + 1] = [Bucket(key, old.count + 1, (*old.items, item))]

    def newest(self, key: str, amount: int) -> list[T]:
        """The newest items first. Reads only as many documents as it needs."""
        found: list[T] = []
        for bucket in reversed(self.buckets_of(key)):
            if len(found) >= amount:
                break
            found += reversed(bucket.items)
        return found[:amount]
