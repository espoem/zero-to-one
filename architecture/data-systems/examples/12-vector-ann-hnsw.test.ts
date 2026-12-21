import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { InvertedIndexBM25, ToyHNSW, euclideanDistance } from './lib/12-vector-ann-hnsw.ts';

export { InvertedIndexBM25, ToyHNSW, euclideanDistance };

describe('Indexing Retrieval: BM25 Lexical & Vector ANN Search', () => {
  it('correctly ranks documents using Okapi BM25 relevance scoring', () => {
    const bm25 = new InvertedIndexBM25();

    bm25.addDocument(1, 'Distributed systems use consensus protocols like Paxos and Raft.');
    bm25.addDocument(2, 'Relational databases use B-Trees and Write-Ahead Logging.');
    bm25.addDocument(
      3,
      'Raft is a consensus algorithm designed for ease of understanding in distributed systems.',
    );

    // Query for 'consensus distributed'
    const results = bm25.score('consensus distributed');

    assert.equal(results.length > 0, true);
    // Doc 1 and Doc 3 mention both terms; Doc 2 mentions neither
    const topDocIds = results.slice(0, 2).map((r) => r.docId);
    assert.equal(topDocIds.includes(1), true);
    assert.equal(topDocIds.includes(3), true);
    assert.equal(
      results.some((r) => r.docId === 2),
      false,
    );
  });

  it('evaluates Vector Approximate Nearest Neighbor search against brute-force ground truth', () => {
    const ann = new ToyHNSW(8);
    const vectorDim = 16;
    const numVectors = 100;

    // Generate deterministic pseudo-random vectors
    const dataset: { id: number; vector: number[] }[] = [];
    for (let i = 0; i < numVectors; i++) {
      const vec: number[] = [];
      for (let d = 0; d < vectorDim; d++) {
        vec.push(Math.sin(i * 10 + d));
      }
      dataset.push({ id: i, vector: vec });
      ann.insert(i, vec);
    }

    const queryVec: number[] = Array.from({ length: vectorDim }, (_, d) => Math.cos(d));

    // 1. Brute-force exact search (ground truth)
    const exact = dataset
      .map((item) => ({ id: item.id, dist: euclideanDistance(queryVec, item.vector) }))
      .sort((a, b) => a.dist - b.dist);
    const exactTopK = exact.slice(0, 5).map((x) => x.id);

    // 2. ANN graph search
    const annResults = ann.search(queryVec, 5).map((x) => x.id);

    // Assert that ANN search discovered top candidates with high overlap
    const overlap = annResults.filter((id) => exactTopK.includes(id));
    assert(
      overlap.length >= 3,
      `Expected at least 3/5 overlap with exact top-5, got ${overlap.length}`,
    );
  });
});
