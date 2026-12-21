import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { ShrinkingArray } from './lib/shrinking-array.ts';

describe('Module 01 (deep): shrinking array policies', () => {
  it('shrinking at size = cap/2 thrashes; shrinking at cap/4 keeps copies O(operations)', () => {
    const run = (shrinkAt: number) => {
      const v = new ShrinkingArray(shrinkAt);
      for (let i = 0; i < 1024; i++) v.push(); // size = cap = 1024
      v.push(); // forces cap -> 2048, size = 1025
      const start = v.copies;
      const ops = 2000;
      for (let i = 0; i < ops; i++) {
        if (i % 2 === 0) v.pop();
        else v.push();
      }
      return { extra: v.copies - start, ops };
    };
    // Naive policy: shrink as soon as size <= cap/2. Alternating pop/push at 1025 <-> 1024 copies ~1024 every op.
    const naive = run(0.5);
    assert.ok(naive.extra > naive.ops * 500, `naive copies ${naive.extra}`);
    // Quarter policy: after the doubling above the vector is exactly half full, so the alternation never reaches cap/4.
    const quarter = run(0.25);
    assert.equal(quarter.extra, 0);
  });

  it('quarter policy: every sequence of n operations performs at most 3n element copies (property)', () => {
    fc.assert(
      fc.property(fc.array(fc.boolean(), { maxLength: 400 }), (ops) => {
        const v = new ShrinkingArray(0.25);
        let n = 0;
        for (const push of ops) {
          if (push || v.size === 0) v.push();
          else v.pop();
          n++;
        }
        assert.ok(v.copies <= 3 * n, `${v.copies} copies in ${n} ops`);
      }),
      { seed: 11, numRuns: 300 },
    );
  });
});
