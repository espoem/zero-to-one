import test from 'node:test';
import assert from 'node:assert/strict';
import { factorialTail, shrinkInt, forAllSizedInt } from '../lib/07-pbt-algorithms.ts';

test('Module 01: factorialTail computes exact BigInt factorial iteratively', () => {
  assert.strictEqual(factorialTail(0), 1n);
  assert.strictEqual(factorialTail(1), 1n);
  assert.strictEqual(factorialTail(10), 3_628_800n);
  assert.strictEqual(factorialTail(25), 15_511_210_043_330_985_984_000_000n);
});

test('Module 07: shrinkInt halves toward target monotonically and terminates at target', () => {
  assert.deepEqual(shrinkInt(0, 42), [21, 10, 5, 2, 1, 0]);
  assert.deepEqual(shrinkInt(0, -10), [-5, -2, -1, 0]);
  assert.deepEqual(shrinkInt(0, 0), []);
});

test('Module 07: forAllSizedInt falsifies at smallest failing size budget', () => {
  const res = forAllSizedInt(
    10,
    3,
    (size, trial) => size * 10 + trial,
    (x) => x < 31,
  );
  assert.deepEqual(res, { tag: 'Falsified', size: 3, sample: 31 });

  const pass = forAllSizedInt(
    5,
    3,
    (size, trial) => size + trial,
    (x) => x >= 0,
  );
  assert.deepEqual(pass, { tag: 'Passed' });
});
