import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { BucketStore } from './lib/03-buckets.ts';

test('a full bucket stays as it is, and the next item opens a new one', () => {
  const store = new BucketStore<number>(2);
  for (const review of [1, 2, 3]) store.append('shoe', review);
  assert.deepEqual(
    store.bucketsOf('shoe').map((b) => b.items),
    [[1, 2], [3]],
  );
});

test('the newest items can come from two buckets', () => {
  const store = new BucketStore<number>(2);
  for (const review of [1, 2, 3]) store.append('shoe', review);
  assert.deepEqual(store.newest('shoe', 2), [3, 2]);
});

test('no item is lost, and no bucket is above the limit', () => {
  const input = fc.array(fc.tuple(fc.constantFrom('a', 'b'), fc.integer()));
  fc.assert(
    fc.property(fc.integer({ min: 1, max: 5 }), input, (limit, entries) => {
      const store = new BucketStore<number>(limit);
      for (const [key, item] of entries) store.append(key, item);
      for (const key of ['a', 'b']) {
        const buckets = store.bucketsOf(key);
        assert.deepEqual(
          buckets.flatMap((b) => b.items),
          entries.filter(([k]) => k === key).map(([, i]) => i),
        );
        assert.ok(buckets.every((b) => b.count === b.items.length && b.count <= limit));
        assert.ok(buckets.slice(0, -1).every((b) => b.count === limit));
      }
    }),
  );
});
