import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { computeContextPrecisionAtK } from './lib/01-rag-retrieval.ts';
import { answerCorrectness, evidenceRecall, scoreRanking } from './lib/08-retrieval-evaluation.ts';

const near = (actual: number, expected: number) =>
  assert.ok(Math.abs(actual - expected) < 0.0005, `${actual} is not near ${expected}`);

describe('Module 05: scores of a ranked list', () => {
  const grades = new Map([
    ['refund-policy', 3],
    ['gift-orders', 1],
    ['currency', 1],
  ]);
  const early = ['refund-policy', 'shipping', 'careers', 'gift-orders', 'press'];
  const complete = ['shipping', 'gift-orders', 'currency', 'careers', 'refund-policy'];

  it('the retriever that misses a document wins every score except recall and precision', () => {
    const a = scoreRanking(early, grades, 5);
    const b = scoreRanking(complete, grades, 5);
    near(a.recall, 2 / 3);
    near(b.recall, 1);
    near(a.precision, 0.4);
    near(b.precision, 0.6);
    assert.equal(a.reciprocalRank, 1);
    assert.equal(b.reciprocalRank, 0.5);
    near(a.ndcg, 0.914);
    near(b.ndcg, 0.472);
    near(computeContextPrecisionAtK([1, 0, 0, 1, 0]), 0.75);
    near(computeContextPrecisionAtK([0, 1, 1, 0, 1]), 0.589);
  });

  it('recall and nDCG are 1 for the ideal order, and all scores stay between 0 and 1', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
    fc.assert(
      fc.property(
        fc.shuffledSubarray(ids, { minLength: 1 }),
        fc.shuffledSubarray(ids, { minLength: 1 }),
        fc.integer({ min: 1, max: 6 }),
        (ranked, relevant, k) => {
          const byGrade = new Map(relevant.map((id, index) => [id, (index % 3) + 1]));
          for (const score of Object.values(scoreRanking(ranked, byGrade, k))) {
            assert.ok(score >= 0 && score <= 1 + 1e-9);
          }
          const ideal = [...byGrade].sort((x, y) => y[1] - x[1]).map(([id]) => id);
          near(scoreRanking(ideal, byGrade, 6).ndcg, 1);
          near(scoreRanking(ideal, byGrade, 6).recall, 1);
        },
      ),
    );
  });
});

describe('Module 05: labels that survive a new chunker', () => {
  const evidence = [{ docId: 'policy', start: 900, end: 1000 }];
  const chunksOf = (size: number) =>
    Array.from({ length: Math.ceil(2000 / size) }, (_, index) => ({
      id: `policy#${index}`,
      docId: 'policy',
      start: index * size,
      end: (index + 1) * size,
    }));

  it('a stored chunk ID points to other text after a change of the chunk size', () => {
    const labelled = chunksOf(500).find((chunk) => evidenceRecall([chunk], evidence) === 1)!;
    assert.equal(labelled.id, 'policy#1');

    const sameId = chunksOf(250).find((chunk) => chunk.id === labelled.id)!;
    assert.equal(evidenceRecall([sameId], evidence), 0);
    assert.equal(evidenceRecall(chunksOf(250), evidence), 1);
  });

  it('a boundary inside the evidence shows as a miss even when every chunk is retrieved', () => {
    assert.equal(evidenceRecall(chunksOf(950), evidence), 0);
  });
});

describe('Module 05: a correct answer is more than a faithful one', () => {
  it('answer correctness combines facts and similarity as in Ragas 0.4.4', () => {
    // One shared fact, one wrong fact, one missing fact: F1 = 0.5.
    near(
      answerCorrectness({ shared: 1, onlyInAnswer: 1, onlyInReference: 1 }, 0.9),
      0.75 * 0.5 + 0.25 * 0.9,
    );
  });

  it('an answer without a single correct fact still gets points for similar words', () => {
    const claims = { shared: 0, onlyInAnswer: 1, onlyInReference: 1 };
    near(answerCorrectness(claims, 0.96), 0.24);
    assert.equal(answerCorrectness(claims, 0.96, [1, 0]), 0);
  });
});
