"""Tests for BM25 and ToyHNSW (BM25_SCORE, HNSW_GREEDY_SEARCH)."""

import math

from hypothesis import given, settings
from hypothesis import strategies as st

from lib.vector_ann_hnsw import (
    BM25Result,
    InvertedIndexBM25,
    SearchCandidate,
    ToyHNSW,
    euclidean_distance,
)


def test_bm25_ranks_matching_documents_and_skips_non_matches() -> None:
    bm25 = InvertedIndexBM25()
    bm25.add_document(1, "Distributed systems use consensus protocols like Paxos and Raft.")
    bm25.add_document(2, "Relational databases use B-Trees and Write-Ahead Logging.")
    bm25.add_document(
        3,
        "Raft is a consensus algorithm designed for ease of understanding in distributed systems.",
    )

    results = bm25.score("consensus distributed")
    assert results
    assert {result.doc_id for result in results} == {1, 3}
    assert all(isinstance(result, BM25Result) for result in results)
    assert all(result.score > 0 for result in results)
    assert results == sorted(results, key=lambda result: -result.score)

    repeated = bm25.score("consensus consensus")
    assert len(repeated) == 2
    single = bm25.score("consensus")
    assert repeated[0].score == single[0].score * 2

    empty = InvertedIndexBM25()
    assert empty.score("anything") == []
    assert bm25.score("unknownterm") == []
    assert bm25.score("") == []


def test_bm25_ignores_punctuation_and_is_case_insensitive() -> None:
    bm25 = InvertedIndexBM25()
    bm25.add_document(1, "Raft, RAFT! Consensus.")
    bm25.add_document(1, "Raft raft consensus")
    results = bm25.score("RAFT")
    assert len(results) == 1
    assert results[0].doc_id == 1
    assert results[0].score > 0


def test_hnsw_distance_edges_and_greedy_search() -> None:
    assert euclidean_distance([0.0, 0.0], [3.0, 4.0]) == 5.0
    assert euclidean_distance([1.0], [1.0]) == 0.0

    empty = ToyHNSW(3)
    assert empty.search([0.0, 0.0], 5) == []

    ann = ToyHNSW(2)
    ann.insert(0, [0.0, 0.0])
    ann.insert(1, [1.0, 0.0])
    ann.insert(2, [10.0, 10.0])
    assert ann.nodes[0].neighbors == {1, 2}
    assert ann.nodes[1].neighbors == {0, 2}
    assert ann.nodes[2].neighbors == {0, 1}

    candidates = ann.search([0.0, 1.0], 2)
    assert [candidate.id for candidate in candidates] == [0, 1]
    assert candidates[0].dist == 1.0
    assert candidates[1].dist == math.sqrt(2.0)
    assert ann.search([0.0, 1.0], 0) == []
    assert len(ann.search([0.0, 1.0], 99)) == 3

    dataset: list[tuple[int, list[float]]] = []
    ann_big = ToyHNSW(8)
    for index in range(100):
        vector = [math.sin(index * 10 + dim) for dim in range(16)]
        dataset.append((index, vector))
        ann_big.insert(index, vector)
    query = [math.cos(dim) for dim in range(16)]
    exact = sorted(
        ({"id": index, "dist": euclidean_distance(query, vector)} for index, vector in dataset),
        key=lambda item: float(item["dist"]),
    )
    exact_top = [int(item["id"]) for item in exact[:5]]
    results = ann_big.search(query, 5)
    assert len(results) == 5
    assert len(set(candidate.id for candidate in results)) == 5
    assert sum(candidate.id in exact_top for candidate in results) >= 3


@settings(max_examples=80)
@given(
    documents=st.lists(
        st.lists(
            st.sampled_from(["alpha", "beta", "gamma", "delta", "epsilon"]),
            max_size=8,
        ),
        max_size=12,
    ),
    query_terms=st.lists(
        st.sampled_from(["alpha", "beta", "gamma", "delta", "epsilon", "zeta"]),
        max_size=5,
    ),
)
def test_property_bm25_matches_naive_oracle(
    documents: list[list[str]],
    query_terms: list[str],
) -> None:
    bm25 = InvertedIndexBM25()
    for doc_id, tokens in enumerate(documents):
        bm25.add_document(doc_id, " ".join(tokens))

    results = bm25.score(" ".join(query_terms))
    n_docs = len(documents)
    if n_docs == 0 or not query_terms:
        assert results == []
        return

    avgdl = sum(len(tokens) for tokens in documents) / n_docs
    expected_scores: dict[int, float] = {}
    for term in query_terms:
        doc_freq = sum(1 for tokens in documents if term in tokens)
        if doc_freq == 0:
            continue
        idf = math.log((n_docs - doc_freq + 0.5) / (doc_freq + 0.5) + 1.0)
        for doc_id, tokens in enumerate(documents):
            tf = tokens.count(term)
            if tf == 0:
                continue
            doc_len = len(tokens)
            tf_weight = (tf * (bm25.k1 + 1.0)) / (
                tf + bm25.k1 * (1.0 - bm25.b + bm25.b * (doc_len / avgdl))
            )
            expected_scores[doc_id] = expected_scores.get(doc_id, 0.0) + idf * tf_weight

    assert {result.doc_id for result in results} == set(expected_scores)
    assert results == sorted(results, key=lambda result: -result.score)
    for result in results:
        assert math.isclose(result.score, expected_scores[result.doc_id], rel_tol=1e-12)
        assert result.score > 0.0


@settings(max_examples=60)
@given(
    vectors=st.lists(
        st.lists(
            st.floats(
                min_value=-10.0,
                max_value=10.0,
                allow_nan=False,
                allow_infinity=False,
            ),
            min_size=2,
            max_size=3,
        ),
        min_size=0,
        max_size=15,
    ),
    query=st.lists(
        st.floats(
            min_value=-10.0,
            max_value=10.0,
            allow_nan=False,
            allow_infinity=False,
        ),
        min_size=2,
        max_size=3,
    ),
    m=st.integers(min_value=1, max_value=4),
    k=st.integers(min_value=0, max_value=20),
)
def test_property_hnsw_search_returns_sorted_valid_candidates(
    vectors: list[list[float]],
    query: list[float],
    m: int,
    k: int,
) -> None:
    if vectors:
        dim = len(vectors[0])
        vectors = [vector[:dim] for vector in vectors if len(vector) >= dim]
        query = query[:dim] if len(query) >= dim else (query + [0.0] * dim)[:dim]

    ann = ToyHNSW(m)
    for node_id, vector in enumerate(vectors):
        ann.insert(node_id, vector)

    results = ann.search(query, k)
    if not vectors or k == 0:
        assert results == []
    assert len(results) <= min(k, len(vectors))
    assert all(isinstance(candidate, SearchCandidate) for candidate in results)
    assert len({candidate.id for candidate in results}) == len(results)
    distances = [candidate.dist for candidate in results]
    assert distances == sorted(distances)
    for candidate in results:
        assert 0 <= candidate.id < len(vectors)
        expected = euclidean_distance(query, vectors[candidate.id])
        assert math.isclose(candidate.dist, expected, rel_tol=1e-12, abs_tol=1e-12)
    if vectors:
        assert all(ann.nodes[candidate.id].id == candidate.id for candidate in results)
