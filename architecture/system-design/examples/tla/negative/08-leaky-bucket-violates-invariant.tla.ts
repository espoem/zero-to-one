// Seeded-bug spec: off-by-one overflow admits capacity + 1, so leakyBucketBounded must fail (exit 12).
// Bounds: one key 'k', capacity 2, leak rate 1 req/s, clock advance 500|1000 ms, at most 4 steps.
// Unmodeled: multiple keys, non-integer leak rates, queueing delay scheduling, clock rollback, and distributed coordination.
// Implementation: architecture/system-design/examples/lib/system-design-models.ts (FakeClock, LeakyBucketLimiter).
import { FakeClock, LeakyBucketLimiter } from './mutants/leaky-bucket-bug.ts';

let clock = new FakeClock(0);
let limiter = new LeakyBucketLimiter(2, 1, clock);
let steps = 0;
let elapsedMs = 0;
let allowedCount = 0;
let violation = false;

export const allow = () => {
  if (steps >= 4) return;
  const res = limiter.allow('k');
  if (res.allowed) {
    allowedCount += 1;
    if (res.remaining < 0 || res.remaining >= 2 || res.retryAfterMs !== 0) {
      violation = true;
    }
  } else {
    if (res.remaining !== 0 || res.retryAfterMs <= 0) {
      violation = true;
    }
  }
  steps += 1;
};

export const advanceClock = (ms: 500 | 1000) => {
  if (steps >= 4) return;
  clock.advance(ms);
  elapsedMs += ms;
  steps += 1;
};

// Invariant: [Module 08 §2.2](../../../modules/08-rate-limiting-load-shedding-and-resilience.md#22-leaky-bucket)
// Total admitted requests never exceed bucket capacity plus leaked outflow, accepted
// remaining stays in [0, capacity - 1], and rejections report retryAfterMs > 0.
export const leakyBucketBounded = (): boolean => {
  if (violation) return false;
  const maxAllowed = 2 + Math.floor(elapsedMs / 1000);
  return allowedCount <= maxAllowed;
};
