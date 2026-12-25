import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import {
  type IndexedDoc,
  type RankedHit,
  scoreBm25,
  scoreDense,
  reciprocalRankFusion,
  postFilterSearch,
  preFilterSearch,
  computeFaithfulness,
  computeContextRecall,
  computeContextPrecisionAtK,
  rougeNRecall,
  modifiedPrecision,
} from './lib/01-rag-retrieval.ts';

describe('RAG Hybrid Search, Filtering Selectivity & Ragas Metrics', () => {
  const corpus: IndexedDoc[] = [
    {
      id: 'doc-exact-err',
      tenantId: 'acme',
      text: 'Kubernetes pod exit code 137 triggers ERR_OOM_KILLED when cgroup memory limit is exceeded.',
      embedding: [0.65, 0.75, 0.1],
    },
    {
      id: 'doc-semantic',
      tenantId: 'acme',
      text: 'Container exhaustion terminates processes abruptly once RAM caps saturate.',
      embedding: [0.96, 0.28, 0.0],
    },
    {
      id: 'doc-noise-1',
      tenantId: 'acme',
      text: 'Pod restart policies control CrashLoopBackOff backoff intervals.',
      embedding: [0.91, 0.41, 0.0],
    },
    {
      id: 'doc-noise-2',
      tenantId: 'acme',
      text: 'Horizontal pod autoscalers scale replicas based on CPU utilization targets.',
      embedding: [0.85, 0.52, 0.0],
    },
  ];

  it('fuses BM25 exact identifier match and dense semantic match via RRF (k=60)', () => {
    const query = 'troubleshoot container memory crash ERR_OOM_KILLED';
    const queryEmbedding = [0.95, 0.31, 0.0];

    const bm25Hits = scoreBm25(corpus, query);
    const denseHits = scoreDense(corpus, queryEmbedding);

    // Dense alone ranks doc-semantic #1 and misses exact ERR_OOM_KILLED priority
    assert.equal(denseHits[0]?.id, 'doc-semantic');
    // BM25 ranks doc-exact-err #1 due to rare token ERR_OOM_KILLED
    assert.equal(bm25Hits[0]?.id, 'doc-exact-err');

    const fused = reciprocalRankFusion([bm25Hits, denseHits], 60);
    const topTwo = new Set(fused.slice(0, 2).map((h) => h.id));
    assert.ok(topTwo.has('doc-exact-err'));
    assert.ok(topTwo.has('doc-semantic'));
    assert.ok((fused[1]?.score ?? 0) - (fused[2]?.score ?? 0) > 0.01);
  });

  it('proves RRF scores are strictly bounded and monotone with rank', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 50 }),
        fc.integer({ min: 1, max: 50 }),
        fc.integer({ min: 1, max: 100 }),
        (lenBeforeBetter, gap, k) => {
          const prefix: RankedHit[] = Array.from({ length: lenBeforeBetter - 1 }, (_, i) => ({
            id: `p-${i}`,
            score: 1,
          }));
          const middle: RankedHit[] = Array.from({ length: gap }, (_, i) => ({
            id: `m-${i}`,
            score: 0.5,
          }));
          const list: RankedHit[] = [
            ...prefix,
            { id: 'better', score: 0.8 },
            ...middle,
            { id: 'worse', score: 0.2 },
          ];
          const fused = reciprocalRankFusion([list], k);
          const scoreBetter = fused.find((h) => h.id === 'better')?.score ?? 0;
          const scoreWorse = fused.find((h) => h.id === 'worse')?.score ?? 0;
          assert.ok(scoreBetter > scoreWorse);
          assert.ok(scoreBetter <= 1 / (k + 1) + 1e-12);
        },
      ),
    );
  });

  it('demonstrates the post-filter selectivity trap vs pre-filter recall preservation', () => {
    // 104 docs: 99 belong to tenant-big with slightly higher cosine similarity; 5 belong to tenant-small
    const mixedCorpus: IndexedDoc[] = [];
    for (let i = 0; i < 99; i++) {
      mixedCorpus.push({
        id: `big-${i}`,
        tenantId: 'tenant-big',
        text: `Generic policy chunk ${i}`,
        embedding: [0.99 - i * 0.0005, 0.1, 0.0],
      });
    }
    for (let i = 0; i < 5; i++) {
      mixedCorpus.push({
        id: `small-${i}`,
        tenantId: 'tenant-small',
        text: `Tenant small specific policy ${i}`,
        embedding: [0.85 - i * 0.01, 0.2, 0.0],
      });
    }

    const queryVec = [1.0, 0.0, 0.0];
    // Post-filtering top-50 global ANN returns 0 hits for tenant-small!
    const postResults = postFilterSearch(mixedCorpus, queryVec, 'tenant-small', 50, 5);
    assert.equal(postResults.length, 0);

    // Pre-filtering preserves 100% of tenant-small top-5 recall
    const preResults = preFilterSearch(mixedCorpus, queryVec, 'tenant-small', 5);
    assert.equal(preResults.length, 5);
    assert.equal(preResults[0]?.id, 'small-0');
  });

  it('computes Ragas faithfulness, context recall, and rank-aware context precision@K', () => {
    // Grounded answer: 3 of 4 claims supported (1 hallucinated deadline)
    assert.equal(computeFaithfulness(3, 4), 0.75);
    // Reference had 5 claims, 4 attributable to retrieved context
    assert.equal(computeContextRecall(4, 5), 0.8);

    // Rank-aware precision: relevant chunks ranked at [1, 2] score 1.0,
    // while burying the same 2 relevant chunks at [4, 5] drops Context Precision@5 sharply.
    const topRanked = computeContextPrecisionAtK([1, 1, 0, 0, 0]);
    const bottomRanked = computeContextPrecisionAtK([0, 0, 0, 1, 1]);

    assert.equal(topRanked, 1.0);
    // (1/4 + 2/5) / 2 = 0.325
    assert.ok(Math.abs(bottomRanked - 0.325) < 1e-9);
    assert.ok(topRanked > bottomRanked);
  });

  it('ROUGE and BLEU overlap ranks a negated answer above a correct paraphrase', () => {
    const reference = 'the refund is available after delivery';
    const negated = 'the refund is not available after delivery';
    const paraphrase = 'you can return the item for money once it arrives';

    assert.equal(rougeNRecall(negated, reference, 1), 1);
    assert.equal(rougeNRecall(paraphrase, reference, 1), 1 / 6);
    assert.equal(modifiedPrecision(negated, reference, 1), 6 / 7);
    assert.equal(modifiedPrecision(paraphrase, reference, 1), 1 / 10);
    // Bigrams notice the inserted word, but the wrong answer still wins.
    assert.equal(rougeNRecall(negated, reference, 2), 4 / 5);
    assert.equal(rougeNRecall(paraphrase, reference, 2), 0);
  });

  it('BLEU clipping stops a repeated word from scoring full precision', () => {
    const repeated = 'the the the the the the the';
    assert.equal(modifiedPrecision(repeated, 'the cat is on the mat', 1), 2 / 7);
  });
});
