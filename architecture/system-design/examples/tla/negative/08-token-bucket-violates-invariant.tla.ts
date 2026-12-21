// Seeded-bug spec: refill ignores capacity cap, so tokenBucketBounded must fail (exit 12).
// Bounds: one key 'k', capacity 2, refill 1 token/s, clock advance 500|1000 ms, at most 4 steps.
// Unmodeled: multiple keys, fractional refill rates, clock rollback, burst sizing above 2, and distributed coordination.
// Implementation: architecture/system-design/examples/lib/system-design-models.ts (FakeClock, TokenBucketLimiter).
import { FakeClock, TokenBucketLimiter } from './mutants/token-bucket-bug.ts';

let clock = new FakeClock(0);
let limiter = new TokenBucketLimiter(2, 1, clock);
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

// Invariant: [Module 08 §2.1](../../../modules/08-rate-limiting-load-shedding-and-resilience.md#21-token-bucket)
// Total admitted requests never exceed capacity plus earned refills, accepted remaining
// stays within [0, capacity - 1], and rejections return retryAfterMs > 0.
export const tokenBucketBounded = (): boolean => {
  if (violation) return false;
  const maxAllowed = 2 + Math.floor(elapsedMs / 1000);
  return allowedCount <= maxAllowed;
};
