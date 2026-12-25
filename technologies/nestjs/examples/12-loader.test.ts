import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { createLoader } from './lib/12-loader.ts';

test('all keys of one moment need one load, and each caller gets its own row', async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.array(fc.integer({ min: 0, max: 9 }), { minLength: 1 }),
      fc.uniqueArray(fc.integer({ min: 0, max: 9 })),
      async (wanted, stored) => {
        const loads: number[][] = [];
        const load = createLoader(async (keys: number[]) => {
          loads.push(keys);
          // A database returns rows in any order and leaves out unknown keys.
          return new Map(stored.filter((id) => keys.includes(id)).map((id) => [id, `row ${id}`]));
        });
        const rows = await Promise.all(wanted.map((id) => load(id)));
        assert.deepEqual(
          rows,
          wanted.map((id) => (stored.includes(id) ? `row ${id}` : undefined)),
        );
        assert.deepEqual(loads, [[...new Set(wanted)]]);
      },
    ),
  );
});

test('an error reaches all callers, and the next batch works again', async () => {
  let isDown = true;
  const load = createLoader(async (keys: number[]) => {
    if (isDown) throw new Error('The database is down.');
    return new Map(keys.map((key) => [key, key]));
  });
  const results = await Promise.allSettled([load(1), load(2)]);
  assert.deepEqual(
    results.map((result) => result.status),
    ['rejected', 'rejected'],
  );
  isDown = false;
  assert.equal(await load(1), 1);
});
