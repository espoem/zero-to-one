import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { PlanCache } from './lib/05-plan-cache.ts';

const FEW_OPEN = { state: 100, customer: 20_000 };
const MANY_DONE = { state: 19_900, customer: 20 };

test('a plan is used from the cache only after a second query has confirmed it', () => {
  const cache = new PlanCache();
  const how = [1, 2, 3].map(() => cache.run('q', FEW_OPEN).how);
  assert.deepEqual(how, ['planned', 'planned', 'cached']);
});

test('a plan that needs ten times more steps than expected is replaced', () => {
  const cache = new PlanCache();
  for (let i = 0; i < 2; i++) cache.run('q', FEW_OPEN);
  const run = cache.run('q', MANY_DONE);
  assert.deepEqual(run, { plan: 'customer', how: 'replanned', steps: 10 * 100 + 2 * 20 });
  assert.equal(cache.run('q', MANY_DONE).how, 'cached');
});

test('a cached plan may stay although another plan would be nine times faster', () => {
  const cache = new PlanCache();
  for (let i = 0; i < 2; i++) cache.run('q', { a: 100, b: 500 });
  assert.deepEqual(cache.run('q', { a: 900, b: 100 }), { plan: 'a', how: 'cached', steps: 900 });
});

test('after one unusually cheap query some more queries are planned again', () => {
  const cache = new PlanCache();
  cache.run('q', { a: 10, b: 900 });
  const how = [1, 2, 3, 4, 5, 6].map(() => cache.run('q', { a: 100, b: 900 }).how);
  assert.deepEqual(how, ['planned', 'planned', 'planned', 'planned', 'planned', 'cached']);
});

test('a dropped index empties the cache', () => {
  const cache = new PlanCache();
  for (let i = 0; i < 2; i++) cache.run('q', FEW_OPEN);
  cache.clear('q');
  assert.equal(cache.entry('q'), undefined);
  assert.equal(cache.run('q', FEW_OPEN).how, 'planned');
});

test('no query needs more than the limit of the cached plan and one new race', () => {
  const works = fc.record({
    a: fc.integer({ min: 1, max: 500 }),
    b: fc.integer({ min: 1, max: 500 }),
  });
  fc.assert(
    fc.property(fc.array(works, { minLength: 1 }), (queries) => {
      const cache = new PlanCache();
      for (const query of queries) {
        const before = cache.entry('q');
        const { steps } = cache.run('q', query);
        const limit = before?.active === true ? 10 * before.works : 0;
        assert.ok(steps <= limit + 2 * Math.min(query.a, query.b));
      }
    }),
  );
});
