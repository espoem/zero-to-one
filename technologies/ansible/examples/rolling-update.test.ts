import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { RollingUpdate, batchStops, rollingBatches, type Serial } from './lib/rolling-update.ts';

const names = (count: number): string[] =>
  Array.from({ length: count }, (_, index) => `web${index + 1}`);

function run(batches: string[][], limit: number, bad: ReadonlySet<string>): RollingUpdate {
  const update = new RollingUpdate(batches, limit);
  while (!update.stopped && update.batch.length > 0) {
    const batch = [...update.batch];
    update.updateBatch();
    for (const host of batch) update.checkNext(!bad.has(host));
  }
  return update;
}

const hosts = fc.integer({ min: 1, max: 30 }).map(names);
const serial: fc.Arbitrary<Serial> = fc.oneof(
  fc.integer({ min: 1, max: 12 }),
  fc.integer({ min: 1, max: 100 }).map((share): Serial => `${share}%`),
);
const sizes = fc.array(serial, { minLength: 1, maxLength: 4 });

test('a list of sizes grows the batches and its last size repeats', () => {
  const sizesOf = (serials: Serial[]) => rollingBatches(names(10), serials).map((b) => b.length);
  assert.deepEqual(sizesOf([1, 3]), [1, 3, 3, 3]);
  assert.deepEqual(sizesOf([1, '50%', '100%']), [1, 5, 4]);
  assert.deepEqual(sizesOf(['1%']), Array(10).fill(1));
});

test('without a size, one batch holds all hosts', () => {
  assert.deepEqual(rollingBatches(names(3), []), [names(3)]);
});

test('the batches hold each host once and in order', () => {
  fc.assert(
    fc.property(hosts, sizes, (all, serials) => {
      const batches = rollingBatches(all, serials);
      assert.deepEqual(batches.flat(), all);
      assert.ok(batches.every((batch) => batch.length > 0));
    }),
  );
});

test('a batch in which each host failed stops the update also with a limit of 100 percent', () => {
  assert.equal(batchStops(2, 2, 100), true);
  assert.equal(batchStops(1, 2, 100), false);
  assert.equal(batchStops(1, 2, 50), false);
  assert.equal(batchStops(1, 2, 49), true);
});

test('after a bad batch, no host of a later batch is changed', () => {
  fc.assert(
    fc.property(
      hosts,
      sizes,
      fc.integer({ min: 0, max: 100 }),
      fc.func(fc.boolean()),
      (...input) => {
        const [all, serials, limit, isBad] = input;
        const bad = new Set(all.filter((host) => isBad(host)));
        const batches = rollingBatches(all, serials);
        const firstBad = batches.findIndex((batch) =>
          batchStops(batch.filter((host) => bad.has(host)).length, batch.length, limit),
        );
        const reached = firstBad === -1 ? batches : batches.slice(0, firstBad + 1);
        assert.deepEqual(run(batches, limit, bad).updated, reached.flat());
      },
    ),
  );
});
