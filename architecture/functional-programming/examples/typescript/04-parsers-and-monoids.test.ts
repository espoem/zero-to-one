import test from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import {
  literal,
  attempt,
  or,
  flatMap,
  jsonValue,
  parseFull,
  intAddition,
  intMultiplication,
  productMonoid,
  foldMapV,
  countWordsParallel,
} from '../lib/04-parsers-and-monoids.ts';

// =============================================================================
// Tests
// =============================================================================

test('Module 08: JSON parser parses nested objects, arrays, numbers, and booleans', () => {
  const input = ' { "id": 42, "ok": true, "tags": ["fp", "scala3"], "meta": null } ';
  const res = parseFull(jsonValue(), input);
  assert.strictEqual(res.tag, 'Success');
  if (res.tag === 'Success') {
    assert.deepEqual(res.value, {
      id: 42,
      ok: true,
      tags: ['fp', 'scala3'],
      meta: null,
    });
  }
});

test('Module 08 negative test: committed failure blocks backtracking unless wrapped in attempt', () => {
  const pLeft = flatMap(literal('ab'), () => literal('c'));
  const pRight = literal('abd');

  // 'ab' consumes 2 chars, so failing on 'c' commits the left branch and blocks pRight
  const committedChoice = or(pLeft, () => pRight);
  const r1 = committedChoice({ input: 'abd', offset: 0 });
  assert.strictEqual(r1.tag, 'Failure');
  if (r1.tag === 'Failure') {
    assert.strictEqual(r1.isCommitted, true);
  }

  // Wrapping pLeft in attempt resets isCommitted on failure, allowing fallback to pRight
  const backtrackingChoice = or(attempt(pLeft), () => pRight);
  const r2 = backtrackingChoice({ input: 'abd', offset: 0 });
  assert.deepEqual(r2, { tag: 'Success', value: 'abd', consumed: 3 });
});

test('Module 09: WC monoid counts words identically across arbitrary chunk splits and fuses sum+product', () => {
  const sample = '  lorem ipsum   dolor sit amet  ';
  assert.strictEqual(countWordsParallel(sample), 5);

  // Single-pass fusion via productMonoid: compute sum and product in one balanced fold
  const sumAndProduct = foldMapV(
    [10, 20, 30, 40],
    productMonoid(intAddition, intMultiplication),
    (n) => [n, n] as const,
  );
  assert.deepEqual(sumAndProduct, [100, 240_000]);
});

test('Module 09 negative property test: subtraction and IEEE 754 float addition violate Monoid associativity', () => {
  const subViolates = fc.check(
    fc.property(fc.integer(), fc.integer(), fc.integer(), (a, b, c) => a - b - c === a - (b - c)),
    { seed: 7 },
  );
  assert.strictEqual(subViolates.failed, true);

  const floatViolates = fc.check(
    fc.property(
      fc.double({ min: -1e16, max: 1e16, noNaN: true, noDefaultInfinity: true }),
      fc.double({ min: -1e16, max: 1e16, noNaN: true, noDefaultInfinity: true }),
      fc.double({ min: -1e16, max: 1e16, noNaN: true, noDefaultInfinity: true }),
      (a, b, c) => a + b + c === a + (b + c),
    ),
    { seed: 7, numRuns: 500 },
  );
  assert.strictEqual(floatViolates.failed, true);
});
