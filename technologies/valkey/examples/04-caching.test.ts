import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { refreshEarly } from './lib/04-early-refresh.ts';
import { LeasedCache } from './lib/04-leased-cache.ts';

test('of many readers only one loads, and the others wait for the value', () => {
  const cache = new LeasedCache<string>();
  const answers = Array.from({ length: 50 }, () => cache.get('product').kind);
  assert.deepEqual(answers, ['load', ...Array.from({ length: 49 }, () => 'wait')]);
  assert.equal(cache.store('product', 1, 'shoe'), true);
  assert.deepEqual(cache.get('product'), { kind: 'hit', value: 'shoe' });
});

test('a value that was read before a change is not stored after it', () => {
  const cache = new LeasedCache<string>();
  const reader = cache.get('price');
  assert.equal(reader.kind, 'load');
  const old = '10';
  cache.remove('price'); // The price changes to 12 now.
  assert.equal(reader.kind === 'load' && cache.store('price', reader.lease, old), false);
  assert.equal(cache.get('price').kind, 'load');
});

test('a slow reader with a lost lease does not overwrite the value of the next one', () => {
  const cache = new LeasedCache<string>();
  cache.get('k');
  cache.remove('k'); // The first lease has run out.
  cache.get('k');
  assert.equal(cache.store('k', 1, 'late'), false);
  assert.equal(cache.store('k', 2, 'right'), true);
  assert.equal(cache.store('k', 1, 'late'), false);
  assert.deepEqual(cache.get('k'), { kind: 'hit', value: 'right' });
});

test('without an open change the cache holds the present value or nothing', () => {
  const step = fc.oneof(
    fc.record({ kind: fc.constantFrom('look', 'read', 'store'), reader: fc.nat(2) }),
    fc.record({ kind: fc.constantFrom('change', 'remove', 'timeout'), reader: fc.constant(0) }),
  );
  fc.assert(
    fc.property(fc.array(step, { maxLength: 60 }), (steps) => {
      const cache = new LeasedCache<number>();
      let database = 0;
      let open = false;
      const readers: { lease?: number; value?: number }[] = [{}, {}, {}];
      for (const { kind, reader } of steps) {
        const state = readers[reader] ?? {};
        if (kind === 'look') {
          const found = cache.get('k');
          if (found.kind === 'hit' && !open) assert.equal(found.value, database);
          if (found.kind === 'load') readers[reader] = { lease: found.lease };
        } else if (kind === 'read' && state.lease !== undefined) {
          state.value = database;
        } else if (kind === 'store' && state.lease !== undefined && state.value !== undefined) {
          cache.store('k', state.lease, state.value);
          readers[reader] = {};
        } else if (kind === 'change') {
          database += 1;
          open = true;
        } else if (kind === 'remove' || kind === 'timeout') {
          cache.remove('k');
          if (kind === 'remove') open = false;
        }
      }
    }),
  );
});

test('an expired value is always refreshed, and a refresh is rarer the more time is left', () => {
  fc.assert(
    fc.property(fc.nat(1000), fc.double({ min: 0, max: 0.999, noNaN: true }), (late, random) => {
      const entry = { now: 100 + late, expiresAt: 100, loadTime: 5 };
      assert.equal(
        refreshEarly(entry, () => random),
        true,
      );
    }),
  );
  const share = (left: number) => {
    let refreshed = 0;
    for (let i = 0; i < 10_000; i += 1) {
      const entry = { now: 0, expiresAt: left, loadTime: 2 };
      if (refreshEarly(entry, () => i / 10_000)) refreshed += 1;
    }
    return refreshed / 10_000;
  };
  // With d as the load time, the chance with r left is e^(−r / d).
  for (const left of [0, 1, 2, 10]) {
    assert.ok(Math.abs(share(left) - Math.exp(-left / 2)) < 0.001, `${left}: ${share(left)}`);
  }
});
