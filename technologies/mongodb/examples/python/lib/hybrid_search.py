"""Search by meaning, and one result from several lists."""

import math
from collections import defaultdict
from collections.abc import Collection, Mapping, Sequence

from lib.text_index import Hit, best

OFFSET = 60  # softens the difference between the first places


def similarity(a: Sequence[float], b: Sequence[float]) -> float:
    """1 for the same direction, 0.5 for a right angle, 0 for the opposite direction."""
    return (1 + math.sumprod(a, b) / (math.hypot(*a) * math.hypot(*b))) / 2


def nearest(
    vectors: Mapping[str, Sequence[float]], query: Sequence[float], limit: int
) -> list[Hit]:
    """Compares the query with every vector. The time grows with their number."""
    return best({id_: similarity(vector, query) for id_, vector in vectors.items()}, limit)


def recall(found: Collection[str], exact: Collection[str]) -> float:
    """The part of the exact results that a fast search has found."""
    return len(set(found) & set(exact)) / len(exact)


def rank_fusion(
    lists: Mapping[str, Sequence[str]], weights: Mapping[str, float] | None = None
) -> list[Hit]:
    """Joins result lists. Only the places count, because the scores cannot be compared."""
    scores: defaultdict[str, float] = defaultdict(float)
    for name, ids in lists.items():
        weight = (weights or {}).get(name, 1)
        for place, id_ in enumerate(ids, start=1):
            # invariant: scores[id_] is the sum for all lists and places that were read so far
            scores[id_] += weight / (OFFSET + place)
    return best(scores, len(scores))
