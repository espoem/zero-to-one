"""A small inverted index with the scores of BM25."""

import math
import re
from collections import Counter, defaultdict
from collections.abc import Mapping
from typing import NamedTuple

SATURATION = 1.2
LENGTH_WEIGHT = 0.75


class Hit(NamedTuple):
    """A result of a search."""

    id: str
    score: float


def analyze(text: str) -> list[str]:
    """Makes words out of a text: letters and digits, in lower case."""
    return re.findall(r"[^\W_]+", text.lower())


def best(scores: Mapping[str, float], limit: int) -> list[Hit]:
    """The entries with the highest scores. Equal scores are sorted by ID."""
    ordered = sorted(scores.items(), key=lambda entry: (-entry[1], entry[0]))
    return [Hit(*entry) for entry in ordered[:limit]]


class TextIndex:
    """For each word it knows the documents that contain it."""

    def __init__(self, texts: Mapping[str, str]) -> None:
        self._counts: defaultdict[str, dict[str, int]] = defaultdict(dict)
        self._lengths: dict[str, int] = {}
        for id_, text in texts.items():
            words = Counter(analyze(text))
            self._lengths[id_] = words.total()
            for word, count in words.items():
                self._counts[word][id_] = count

    def search(self, query: str, limit: int) -> list[Hit]:
        """The best documents first (BM25). A document needs at least one of the words."""
        scores: defaultdict[str, float] = defaultdict(float)
        size = len(self._lengths)
        average = sum(self._lengths.values()) / size
        for word in analyze(query):
            documents = self._counts.get(word, {})
            rarity = math.log(1 + (size - len(documents) + 0.5) / (len(documents) + 0.5))
            for id_, count in documents.items():
                # invariant: scores[id_] is the sum for the words that were read so far
                length = 1 - LENGTH_WEIGHT + LENGTH_WEIGHT * self._lengths[id_] / average
                scores[id_] += rarity * count / (count + SATURATION * length)
        return best(scores, limit)
