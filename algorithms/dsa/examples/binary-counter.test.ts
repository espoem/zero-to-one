import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { popcount, BinaryCounter } from './lib/binary-counter.ts';

describe('Module 01 (deep): binary counter amortized cost', () => {
  it('binary counter: potential Phi = popcount gives amortized cost <= 2 per increment', () => {
    const c = new BinaryCounter(24);
    let total = 0;
    for (let i = 1; i <= 5000; i++) {
      const before = c.ones;
      const flips = c.increment();
      const amortized = flips + (c.ones - before);
      assert.ok(amortized <= 2, `amortized cost ${amortized} at step ${i}`);
      total += flips;
    }
    assert.equal(total, 2 * 5000 - popcount(5000)); // exact identity: total flips = 2n - popcount(n)
  });

  it('negative test: alternating increment/decrement across 2^k - 1 <-> 2^k costs k+1 flips per op (no O(1) amortization)', () => {
    const k = 16;
    const c = new BinaryCounter(k + 1);
    for (let i = 0; i < 2 ** k - 1; i++) c.increment(); // 0111...1
    let total = 0;
    const ops = 200;
    for (let i = 0; i < ops; i++) total += i % 2 === 0 ? c.increment() : c.decrement();
    assert.equal(total, ops * (k + 1));
  });
});
