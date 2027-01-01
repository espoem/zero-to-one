import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fc from 'fast-check';
import { scaledDotProductAttention, type Matrix } from './lib/04-attention.ts';

const queries = [
  [2, 0, 0, 0],
  [2, 0, 2, 0],
  [0, 2, 2, 0],
];
const keys = [
  [1, 1, 0, 0],
  [0, 1, 1, 1],
  [1, 0, 0, 1],
];
const values = [
  [1, 0],
  [0, 1],
  [1, 1],
];

function assertClose(actual: Matrix, expected: Matrix, tolerance: number): void {
  assert.equal(actual.length, expected.length);
  for (const [i, row] of actual.entries()) {
    for (const [j, value] of row.entries()) {
      assert.ok(Math.abs(value - expected[i]![j]!) < tolerance, `[${i}][${j}] = ${value}`);
    }
  }
}

const vector = fc.array(fc.integer({ min: -4, max: 4 }), { minLength: 4, maxLength: 4 });
const sequence = fc.integer({ min: 1, max: 6 }).chain((n) =>
  fc.record({
    q: fc.array(vector, { minLength: n, maxLength: n }),
    k: fc.array(vector, { minLength: n, maxLength: n }),
    v: fc.array(vector, { minLength: n, maxLength: n }),
  }),
);

describe('Module 04: scaled dot-product attention', () => {
  it('gives the weights and outputs of the worked example', () => {
    const masked = scaledDotProductAttention(queries, keys, values, true);
    assertClose(
      masked.weights,
      [
        [1, 0, 0],
        [0.5, 0.5, 0],
        [0.245, 0.665, 0.09],
      ],
      0.0005,
    );
    assertClose(
      masked.output,
      [
        [1, 0],
        [0.5, 0.5],
        [0.335, 0.755],
      ],
      0.0005,
    );
    const open = scaledDotProductAttention(queries, keys, values);
    assertClose(
      open.weights,
      [
        [0.422, 0.155, 0.422],
        [0.333, 0.333, 0.333],
        [0.245, 0.665, 0.09],
      ],
      0.0005,
    );
  });

  it('each row of weights sums to 1 and masked weights are exactly 0', () => {
    fc.assert(
      fc.property(sequence, ({ q, k, v }) => {
        const { weights } = scaledDotProductAttention(q, k, v, true);
        for (const [i, row] of weights.entries()) {
          assert.ok(Math.abs(row.reduce((a, b) => a + b, 0) - 1) < 1e-12);
          assert.ok(row.slice(i + 1).every((weight) => weight === 0));
        }
      }),
    );
  });

  it('with the causal mask, a new token does not change an earlier output', () => {
    fc.assert(
      fc.property(sequence, vector, vector, vector, ({ q, k, v }, q2, k2, v2) => {
        const before = scaledDotProductAttention(q, k, v, true).output;
        const after = scaledDotProductAttention([...q, q2], [...k, k2], [...v, v2], true).output;
        assert.deepEqual(after.slice(0, -1), before);
      }),
    );
  });

  it('without the mask, a new token changes earlier outputs', () => {
    const short = scaledDotProductAttention(
      queries.slice(0, 2),
      keys.slice(0, 2),
      values.slice(0, 2),
    );
    const long = scaledDotProductAttention(queries, keys, values);
    assert.notDeepEqual(long.output.slice(0, 2), short.output);
  });

  it('the last output needs only the last query and the stored keys and values', () => {
    fc.assert(
      fc.property(sequence, ({ q, k, v }) => {
        const full = scaledDotProductAttention(q, k, v, true).output.at(-1);
        const step = scaledDotProductAttention([q.at(-1)!], k, v).output[0];
        assert.deepEqual(step, full);
      }),
    );
  });

  it('rejects matrices that do not fit together', () => {
    assert.throws(() => scaledDotProductAttention([[1]], [[1, 2]], [[1]]), RangeError);
    assert.throws(() => scaledDotProductAttention([[1]], [[1]], []), RangeError);
    assert.throws(() => scaledDotProductAttention([[1]], [[1], [1]], [[1], [1, 2]]), RangeError);
    assert.throws(() => scaledDotProductAttention([[1]], [[1], [1]], [[1], [1]], true), RangeError);
  });
});
