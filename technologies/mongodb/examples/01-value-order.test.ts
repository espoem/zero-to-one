import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { ObjectId, type Value } from './lib/01-bson-format.ts';
import { compareValues, isLessThan } from './lib/01-value-order.ts';

const inOrder: Value[] = [
  null,
  Number.NaN,
  -5,
  2,
  2.5,
  2n ** 60n,
  '',
  'Z',
  'a',
  'ž',
  {},
  { a: 1 },
  { a: 1, b: 1 },
  { b: 0 },
  { a: 'x' },
  [],
  [1],
  [1, 2],
  [2],
  new ObjectId('65920080aabbccddee000001'),
  false,
  true,
  new Date(0),
  new Date(1),
];

test('types have a fixed order, and values are compared inside a type', () => {
  for (const [i, a] of inOrder.entries()) {
    for (const [j, b] of inOrder.entries()) {
      assert.equal(compareValues(a, b), Math.sign(i - j), `${String(a)} and ${String(b)}`);
    }
  }
});

test('numbers of different types with the same value are equal', () => {
  assert.equal(compareValues(2, 2n), 0);
  assert.equal(compareValues(2 ** 53, 2n ** 53n + 1n), -1);
});

test('a comparison in a query matches only values of the same type', () => {
  assert.equal(isLessThan(5, 10), true);
  assert.equal(isLessThan('5', 10), false);
  assert.equal(isLessThan(null, 10), false);
});

test('a comparison with an array asks whether one element matches', () => {
  assert.equal(isLessThan([50, 5], 10), true);
  assert.equal(isLessThan([50, 60], 10), false);
});

test('sorting gives the same result for every start order', () => {
  fc.assert(
    fc.property(fc.shuffledSubarray(inOrder, { minLength: inOrder.length }), (mixed) => {
      assert.deepEqual(mixed.toSorted(compareValues), inOrder);
    }),
  );
});
