// Seeded-bug spec: GCRA tauScaled allows burst + 1, so gcraBounded must fail (exit 12).
// Bounds: one key 'k', limit 1, periodMs 1000 ms, burst 2, clock advance 500|1000 ms, at most 4 steps.
// Unmodeled: multiple keys, limit > 1 fractional emission intervals, clock rollback, and distributed shared state.
// Implementation: architecture/system-design/examples/lib/system-design-models.ts (FakeClock, GcraLimiter).
import { FakeClock, GcraLimiter } from './mutants/gcra-bug.ts';

let clock = new FakeClock(0);
let limiter = new GcraLimiter(1, 1000, 2, clock);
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

// Invariant: [Module 08 §2.6](../../../modules/08-rate-limiting-load-shedding-and-resilience.md#26-gcra-generic-cell-rate-algorithm)
// Total admitted requests never exceed burst plus elapsed emission intervals, accepted
// remaining stays in [0, burst - 1], and rejections return retryAfterMs > 0.
export const gcraBounded = (): boolean => {
  if (violation) return false;
  const maxAllowed = 2 + Math.floor(elapsedMs / 1000);
  return allowedCount <= maxAllowed;
};
