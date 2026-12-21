"""BM25 lexical inverted index and toy HNSW greedy search (architecture/data-systems Module 03)."""

from __future__ import annotations

import math
import re
from dataclasses import dataclass, field

_TOKEN_RE = re.compile(r"\b\w+\b", re.ASCII)


def _tokenize(text: str) -> list[str]:
    return _TOKEN_RE.findall(text.lower())


@dataclass(frozen=True)
class BM25Result:
    doc_id: int
    score: float


class InvertedIndexBM25:
    """Okapi BM25 inverted index with per-document term frequencies."""

    def __init__(self, k1: float = 1.2, b: float = 0.75) -> None:
        self.k1 = k1
        self.b = b
        self.documents: dict[int, list[str]] = {}
        self.postings: dict[str, dict[int, int]] = {}
        self.total_length = 0

    def add_document(self, doc_id: int, text: str) -> None:
        tokens = _tokenize(text)
        self.documents[doc_id] = tokens
        self.total_length += len(tokens)
        for token in tokens:
            term_postings = self.postings.setdefault(token, {})
            term_postings[doc_id] = term_postings.get(doc_id, 0) + 1

    def score(self, query: str) -> list[BM25Result]:
        query_tokens = _tokenize(query)
        n_docs = len(self.documents)
        if n_docs == 0:
            return []
        avgdl = self.total_length / n_docs
        scores: dict[int, float] = {}

        for term in query_tokens:
            term_postings = self.postings.get(term)
            if term_postings is None:
                continue
            df = len(term_postings)
            idf = math.log((n_docs - df + 0.5) / (df + 0.5) + 1.0)
            for doc_id, tf in term_postings.items():
                doc_len = len(self.documents[doc_id])
                tf_weight = (tf * (self.k1 + 1.0)) / (
                    tf + self.k1 * (1.0 - self.b + self.b * (doc_len / avgdl))
                )
                term_score = idf * tf_weight
                scores[doc_id] = scores.get(doc_id, 0.0) + term_score

        results = [BM25Result(doc_id=doc_id, score=score) for doc_id, score in scores.items()]
        results.sort(key=lambda item: -item.score)
        return results


def euclidean_distance(a: list[float], b: list[float]) -> float:
    total = 0.0
    for index in range(len(a)):
        diff = a[index] - b[index]
        total += diff * diff
    return math.sqrt(total)


@dataclass
class HNSWNode:
    id: int
    vector: list[float]
    neighbors: set[int] = field(default_factory=set)


@dataclass(frozen=True)
class SearchCandidate:
    id: int
    dist: float


class ToyHNSW:
    """Single-layer proximity graph with greedy routing search."""

    def __init__(self, m: int = 8) -> None:
        self.m = m
        self.nodes: list[HNSWNode] = []

    def insert(self, node_id: int, vector: list[float]) -> None:
        new_node = HNSWNode(id=node_id, vector=vector)
        if self.nodes:
            distances = [(node, euclidean_distance(vector, node.vector)) for node in self.nodes]
            distances.sort(key=lambda item: item[1])
            for node, _ in distances[: self.m]:
                new_node.neighbors.add(node.id)
                node.neighbors.add(new_node.id)
        self.nodes.append(new_node)

    def search(self, query: list[float], k: int) -> list[SearchCandidate]:
        if not self.nodes:
            return []

        current = self.nodes[0]
        current_dist = euclidean_distance(query, current.vector)
        visited = {current.id}
        candidates = [SearchCandidate(id=current.id, dist=current_dist)]

        changed = True
        while changed:
            changed = False
            for neighbor_id in current.neighbors:
                if neighbor_id not in visited:
                    visited.add(neighbor_id)
                    neighbor = next(node for node in self.nodes if node.id == neighbor_id)
                    dist = euclidean_distance(query, neighbor.vector)
                    candidates.append(SearchCandidate(id=neighbor.id, dist=dist))
                    if dist < current_dist:
                        current = neighbor
                        current_dist = dist
                        changed = True

        candidates.sort(key=lambda candidate: candidate.dist)
        return candidates[:k]
