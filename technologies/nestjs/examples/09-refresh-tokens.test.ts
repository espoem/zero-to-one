import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { newFamily, refresh } from './lib/09-refresh-tokens.ts';

test('each token works once, and after a reuse none works', () => {
  fc.assert(
    fc.property(fc.array(fc.integer({ min: 1, max: 6 }), { maxLength: 30 }), (tokens) => {
      let family = newFamily;
      const renewed: number[] = [];
      let reused = false;
      for (const token of tokens) {
        const [next, result] = refresh(family, token);
        if (result === 'renewed') {
          assert.ok(!reused);
          renewed.push(token);
        }
        if (result === 'reuse') reused = true;
        assert.equal(next.revoked, reused);
        family = next;
      }
      assert.deepEqual(
        renewed,
        renewed.map((_, index) => index + 1),
      );
    }),
  );
});

test('a client that repeats a request after a lost answer is signed out', () => {
  const [afterFirst] = refresh(newFamily, 1); // the answer with token 2 is lost
  const [afterRetry, result] = refresh(afterFirst, 1);
  assert.equal(result, 'reuse');
  assert.equal(refresh(afterRetry, 2)[1], 'refused');
});
