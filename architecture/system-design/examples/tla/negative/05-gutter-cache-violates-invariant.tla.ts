// Seeded-bug spec: mutant violates gutterServesOnlyUnexpired with a seeded bug, so exit 12 is expected.
// Bounds: one key 'k', gutter TTL 1000 ms, clock advance 500|1000 ms, values v1|v2, at most 5 steps.
// Unmodeled: multiple keys, eviction, primary re-fill during outage, and loader errors.
// Implementation: architecture/system-design/examples/lib/system-design-models.ts (FakeClock, GutterCache).
import { FakeClock } from '../../lib/system-design-models.ts';
import { GutterCache } from './mutants/gutter-cache-bug.ts';

const clock = new FakeClock(0);
const cache = new GutterCache<string>(1000, () => clock.now());
let steps = 0;
let loaderCalls = 0;
let lastDbLoadAt = -1;
let violation = false;

export const setPrimary = (value: 'v1' | 'v2') => {
  if (steps >= 5) return;
  cache.setPrimary('k', value);
  steps += 1;
};

export const failPrimary = () => {
  if (steps >= 5) return;
  cache.failPrimary();
  steps += 1;
};

export const fetchValue = () => {
  if (steps >= 5) return;
  const before = loaderCalls;
  const res = cache.get('k', () => {
    loaderCalls += 1;
    return 'vdb';
  });
  if (res.source === 'db') {
    lastDbLoadAt = clock.now();
    if (loaderCalls !== before + 1 || res.dbLoads !== loaderCalls) violation = true;
  } else if (res.source === 'gutter') {
    if (lastDbLoadAt < 0 || clock.now() - lastDbLoadAt >= 1000 || res.dbLoads !== loaderCalls) {
      violation = true;
    }
  } else if (res.dbLoads !== loaderCalls) {
    violation = true;
  }
  steps += 1;
};

export const advanceClock = (ms: 500 | 1000) => {
  if (steps >= 5) return;
  clock.advance(ms);
  steps += 1;
};

// Invariant: [Module 05 §3.2](../../../modules/05-caching-strategies-and-invalidation.md#32-cache-aside-stale-write-race-condition)
// Gutter hits only serve unexpired values without a database load; expired entries fall back to a fresh DB load.
export const gutterServesOnlyUnexpired = (): boolean => !violation;
