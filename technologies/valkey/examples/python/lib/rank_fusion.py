from collections import defaultdict
from collections.abc import Sequence


def fuse(
    rankings: Sequence[Sequence[str]], *, constant: int = 60, window: int = 20
) -> list[tuple[str, float]]:
    """Reciprocal rank fusion: joins ranked lists whose scores cannot be compared."""
    scores: defaultdict[str, float] = defaultdict(float)
    for ranking in rankings:
        for rank, key in enumerate(ranking[:window], start=1):
            scores[key] += 1 / (constant + rank)
    return sorted(scores.items(), key=lambda entry: (-entry[1], entry[0]))
