"""An index as a sorted list of keys. The server uses a B-tree for the same order."""

from bisect import bisect_left
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from functools import cmp_to_key

from lib.bson_format import Document, Value
from lib.document_update import apply_update
from lib.value_order import compare_values

type Key = tuple[Value, ...]


@dataclass(frozen=True)
class IndexField:
    """One field of an index. The direction is 1 or -1."""

    path: str
    direction: int = 1


@dataclass(frozen=True)
class Range:
    """An inclusive range of values. A missing end is an empty tuple, because null is a value."""

    low: tuple[Value] | tuple[()] = ()
    high: tuple[Value] | tuple[()] = ()

    @classmethod
    def exactly(cls, value: Value) -> Range:
        return cls((value,), (value,))


def _look(document: Document, path: str) -> tuple[Value, str | None]:
    """The value under a path, and the first array on the way to it."""
    value: Value = document
    parts = path.split(".")
    for depth, part in enumerate(parts, 1):
        value = value.get(part) if isinstance(value, dict) else None
        if isinstance(value, list):
            return value, ".".join(parts[:depth])
    return value, None


def keys_of(document: Document, fields: Sequence[IndexField]) -> list[Key]:
    """The keys of one document. An array gives one key for each item."""
    found = [_look(document, field.path) for field in fields]
    arrays = sorted({array for _, array in found if array is not None})
    if len(arrays) > 1:
        raise ValueError(f"cannot index parallel arrays: {', '.join(arrays)}")
    if not arrays:
        return [tuple(value for value, _ in found)]
    [path] = arrays
    items, _ = _look(document, path)
    if not isinstance(items, list) or not items:
        return keys_of(apply_update(document, {"$unset": {path: ""}}), fields)
    keys: list[Key] = []
    for item in items:
        # invariant: one item stands in for the array, so all fields of a key come from it
        for key in keys_of(apply_update(document, {"$set": {path: item}}), fields):
            if all(compare_values(list(key), list(other)) for other in keys):
                keys.append(key)
    return keys


class CompoundIndex:
    """Finds documents by one or more fields."""

    def __init__(self, *fields: IndexField, unique: bool = False) -> None:
        self._fields = fields
        self._unique = unique
        self._entries: list[tuple[Key, int]] = []

    def __len__(self) -> int:
        return len(self._entries)

    def put(self, identity: int, document: Document) -> None:
        """Adds or replaces the entries of a document."""
        others = [entry for entry in self._entries if entry[1] != identity]
        added = [(key, identity) for key in keys_of(document, self._fields)]
        if self._unique and any(not self._compare(a, b) for a, _ in added for b, _ in others):
            raise ValueError("duplicate key")
        order = cmp_to_key(self._compare)
        self._entries = sorted([*others, *added], key=lambda entry: (order(entry[0]), entry[1]))

    def remove(self, identity: int) -> None:
        self._entries = [entry for entry in self._entries if entry[1] != identity]

    def scan(self, *ranges: Range) -> tuple[list[int], int]:
        """Returns the matching documents and the number of keys that were read."""
        ids: list[int] = []
        examined = 0
        at = self._seek((), ranges, 0)
        while at < len(self._entries):
            key, identity = self._entries[at]
            examined += 1
            # invariant: ids contains every match before `at`, in the order of the index
            sides = (self._side(f, value, ranges[f]) for f, value in enumerate(key))
            field, side = next(((f, s) for f, s in enumerate(sides) if s), (len(key), 0))
            if side == 0:
                ids.append(identity)
                at += 1
            elif side < 0:
                at = self._seek(key[:field], ranges, at + 1)
            else:
                # Go on with the next value of an earlier field that has not reached its end.
                while field and self._is_at_end(field - 1, key, ranges):
                    field -= 1
                if field == 0:
                    break
                at = self._after(key[:field], at)
        return list(dict.fromkeys(ids)), examined

    def _side(self, field: int, value: Value, limits: Range) -> int:
        """-1 before the range, 0 inside, 1 after it, in the direction of the field."""
        direction = self._fields[field].direction
        if any(compare_values(value, low) < 0 for low in limits.low):
            return -direction
        if any(compare_values(value, high) > 0 for high in limits.high):
            return direction
        return 0

    def _is_at_start(self, field: int, key: Key, ranges: Sequence[Range]) -> bool:
        limits = ranges[field]
        bound = limits.low if self._fields[field].direction == 1 else limits.high
        return any(compare_values(key[field], value) == 0 for value in bound)

    def _is_at_end(self, field: int, key: Key, ranges: Sequence[Range]) -> bool:
        limits = ranges[field]
        bound = limits.high if self._fields[field].direction == 1 else limits.low
        return any(compare_values(key[field], value) == 0 for value in bound)

    def _seek(self, prefix: Key, ranges: Sequence[Range], start: int) -> int:
        """The first entry that has reached the start of the ranges under a prefix."""

        def reached(key: Key) -> bool:
            order = self._compare(key[: len(prefix)], prefix)
            if order:
                return order > 0
            for field in range(len(prefix), len(self._fields)):
                if self._side(field, key[field], ranges[field]) < 0:
                    return False
                if not self._is_at_start(field, key, ranges):
                    return True
            return True

        return self._next(start, reached)

    def _after(self, prefix: Key, start: int) -> int:
        """The first entry behind all entries with this prefix."""
        return self._next(start, lambda key: self._compare(key[: len(prefix)], prefix) > 0)

    def _next(self, start: int, fulfils: Callable[[Key], bool]) -> int:
        """Binary search for the first entry from `start` on that fulfils a condition."""
        return bisect_left(self._entries, True, lo=start, key=lambda entry: fulfils(entry[0]))

    def _compare(self, a: Key, b: Key) -> int:
        for field, left, right in zip(self._fields, a, b, strict=False):
            if order := compare_values(left, right) * field.direction:
                return order
        return 0
