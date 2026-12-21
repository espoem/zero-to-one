// Seeded-bug spec: mutant violates coldWarmupHonoursHoldOff with a seeded bug, so exit 12 is expected.
// Bounds: one key 'k' warm value 'warm', holdOff 2000 ms, clock advance 1000|2000 ms, at most 5 steps.
// Unmodeled: multiple keys, concurrent delete/add races beyond action order, and warm-read failures.
// Implementation: architecture/system-design/examples/lib/system-design-models.ts (FakeClock, ColdClusterWarmup).
import { ColdClusterWarmup } from './mutants/cold-cluster-warmup-bug.ts';
import { FakeClock } from '../../lib/system-design-models.ts';

const clock = new FakeClock(0);
const warm = new Map<string, string>([['k', 'warm']]);
const cache = new ColdClusterWarmup<string>(warm, 2000);
let steps = 0;
let didDelete = false;
let lastDeleteAt = -1;
let violation = false;

export const deleteInCold = () => {
  if (steps >= 5) return;
  cache.deleteInCold('k', clock.now());
  didDelete = true;
  lastDeleteAt = clock.now();
  steps += 1;
};

export const read = () => {
  if (steps >= 5) return;
  const res = cache.read('k', clock.now(), () => 'db');
  if (res.source === 'warm' && didDelete && clock.now() < lastDeleteAt + 2000) violation = true;
  if (res.source === 'cold' && res.value !== 'warm' && res.value !== 'db') violation = true;
  steps += 1;
};

export const advanceClock = (ms: 1000 | 2000) => {
  if (steps >= 5) return;
  clock.advance(ms);
  steps += 1;
};

// Invariant: [Module 05 §3.2](../../../modules/05-caching-strategies-and-invalidation.md#32-cache-aside-stale-write-race-condition)
// After a cold-cluster delete, reads do not re-admit warm data during the hold-off window.
export const coldWarmupHonoursHoldOff = (): boolean => !violation;
