import test from 'node:test';
import assert from 'node:assert/strict';

import { Prng } from './lib/prng.ts';

test('Prng matches the cross-language sequence for seed 42', () => {
  const prng = new Prng(42);
  assert.deepEqual(
    [prng.next(), prng.next(), prng.next()],
    [0.6011037519201636, 0.44829055899754167, 0.8524657934904099],
  );
  const bounded = new Prng(42);
  assert.equal(bounded.int(-5, 5), 1);
  assert.equal(bounded.int(0, 100), 45);
});

test('Prng pick, shuffle and empty guard', () => {
  assert.deepEqual(new Prng(1).shuffle([1, 2, 3, 4, 5]), [5, 3, 2, 1, 4]);
  assert.throws(() => new Prng(1).pick([]), /empty/);
});
