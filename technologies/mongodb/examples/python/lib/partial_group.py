"""Groups rows on several shards and joins the partial results."""

from collections.abc import Iterable
from dataclasses import dataclass


@dataclass(frozen=True)
class Partial:
    """Enough to finish a sum, a count, an average and a maximum later."""

    count: int
    sum: int
    max: int

    def __add__(self, other: Partial) -> Partial:
        return Partial(self.count + other.count, self.sum + other.sum, max(self.max, other.max))

    @property
    def average(self) -> float:
        return self.sum / self.count


def merge_groups(parts: Iterable[dict[str, Partial]]) -> dict[str, Partial]:
    """Joins the partial results of several shards. The order does not matter."""
    merged: dict[str, Partial] = {}
    for part in parts:
        # invariant: merged describes all rows of the parts read so far
        for key, partial in part.items():
            merged[key] = merged[key] + partial if key in merged else partial
    return merged


def group_part(rows: Iterable[tuple[str, int]]) -> dict[str, Partial]:
    """What one shard sends: one small partial result for each group."""
    return merge_groups({key: Partial(1, value, value)} for key, value in rows)
