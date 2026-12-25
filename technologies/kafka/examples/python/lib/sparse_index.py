from bisect import bisect_right
from collections.abc import Sequence
from dataclasses import dataclass


@dataclass(frozen=True)
class IndexEntry:
    offset: int
    position: int


def sparse_index_lookup(entries: Sequence[IndexEntry], base_offset: int, target: int) -> IndexEntry:
    index = bisect_right(entries, target, key=lambda entry: entry.offset)
    if index == 0:
        return IndexEntry(offset=base_offset, position=0)
    return entries[index - 1]
