import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { rankFusion } from './lib/11-rank-fusion.ts';
import { nearest, recall, similarity } from './lib/11-vector-search.ts';

test('the similarity depends on the direction and not on the length', () => {
  assert.equal(similarity([1, 0], [5, 0]), 1);
  assert.equal(similarity([1, 0], [0, 3]), 0.5);
  assert.equal(similarity([1, 0], [-2, 0]), 0);
});

test('a filter after the search can leave fewer results than wanted', () => {
  const vectors = new Map([
    ['shoe1', [1, 0]],
    ['shoe2', [0.9, 0.1]],
    ['lamp', [0, 1]],
  ]);
  const lamps = nearest(vectors, [1, 0], 2).filter(({ id }) => id === 'lamp');
  assert.equal(lamps.length, 0);
  const before = new Map([...vectors].filter(([id]) => id === 'lamp'));
  assert.equal(nearest(before, [1, 0], 2).length, 1);
});

test('the recall is the part of the right results that was found', () => {
  assert.equal(recall(['a', 'b', 'x'], ['a', 'b', 'c', 'd']), 0.5);
});

test('a document that is good in both lists beats the winner of one list', () => {
  const [first] = rankFusion({ words: ['a', 'both', 'c'], meaning: ['x', 'both', 'z'] });
  assert.equal(first?.id, 'both');
});

test('a weight changes the influence of a list', () => {
  const lists = { words: ['a', 'b'], meaning: ['b', 'a'] };
  assert.equal(rankFusion(lists, { words: 2 })[0]?.id, 'a');
  assert.equal(rankFusion(lists, { meaning: 2 })[0]?.id, 'b');
});

test('every document of the lists is in the result once', () => {
  const list = fc.uniqueArray(fc.constantFrom('a', 'b', 'c', 'd', 'e'));
  fc.assert(
    fc.property(list, list, (words, meaning) => {
      const fused = rankFusion({ words, meaning });
      const expected = new Set([...words, ...meaning]);
      assert.deepEqual(new Set(fused.map(({ id }) => id)), expected);
      assert.equal(fused.length, expected.size);
    }),
  );
});
