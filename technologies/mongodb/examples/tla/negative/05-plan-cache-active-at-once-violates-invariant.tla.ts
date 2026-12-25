// Seeded-bug spec: the mutant differs in that the first plan of a shape is active at once (exit 12).
// Bounds: one query shape, two plans with 1 or 5 steps, a limit of twice the expected steps, any order of queries and dropped indexes. Unmodeled: several shapes, the size of the cache, plans without a cache entry.
// Implementation: technologies/mongodb/examples/lib/05-plan-cache.ts (PlanCache).
import { PlanCacheBug as PlanCache } from './mutants/05-plan-cache-active-at-once.ts';

type Works = 1 | 5;

const RATIO = 2;
let cache = new PlanCache(RATIO);
let queries = 0;
let steps = 0;
let allowed = 0;

export const query = (a: Works, b: Works) => {
  const before = cache.entry('q');
  const limit = before !== undefined && before.active ? RATIO * before.works : 0;
  steps = cache.run('q', { a, b }).steps;
  allowed = limit + 2 * (a < b ? a : b);
  queries = queries < 2 ? queries + 1 : 2;
};

export const dropIndex = () => {
  cache.clear('q');
  queries = 0;
};

// Invariant: [Module 05 §3](../../../modules/05-query-plans-and-performance.md#3-the-plan-cache) — a bad cached plan is stopped, so a query needs at most the limit and one new race.
export const badPlansAreStopped = (): boolean => steps <= allowed;

// Invariant: [Module 05 §3](../../../modules/05-query-plans-and-performance.md#3-the-plan-cache) — a plan is active only after at least two queries of this shape.
export const activePlansAreConfirmed = (): boolean => {
  const entry = cache.entry('q');
  return entry === undefined || !entry.active || queries === 2;
};
