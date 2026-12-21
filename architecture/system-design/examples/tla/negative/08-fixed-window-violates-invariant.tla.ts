// Seeded-bug spec: off-by-one check admits limit + 1 requests, so fixedWindowEnforcesLimit must fail (exit 12).
// Bounds: one key 'k', limit 2, windowMs 1000 ms, clock advance 500|1000 ms, at most 4 steps.
// Unmodeled: multiple keys, clock rollback, 2x cross-boundary bursts (documented as a known fixed-window property), and distributed counters.
// Implementation: architecture/system-design/examples/lib/system-design-models.ts (FakeClock, FixedWindowLimiter).
import { FakeClock, FixedWindowLimiter } from './mutants/fixed-window-bug.ts';

let clock = new FakeClock(0);
let limiter = new FixedWindowLimiter(2, 1000, clock);
let steps = 0;
let currentWindowId = 0;
let windowAllowed = 0;
let violation = false;

export const allow = () => {
  if (steps >= 4) return;
  const winId = Math.floor(clock.now() / 1000);
  if (winId !== currentWindowId) {
    currentWindowId = winId;
    windowAllowed = 0;
  }
  const res = limiter.allow('k');
  if (res.allowed) {
    windowAllowed += 1;
    if (res.remaining !== 2 - windowAllowed || res.retryAfterMs !== 0) {
      violation = true;
    }
  } else {
    if (windowAllowed < 2 || res.remaining !== 0 || res.retryAfterMs <= 0) {
      violation = true;
    }
  }
  steps += 1;
};

export const advanceClock = (ms: 500 | 1000) => {
  if (steps >= 4) return;
  clock.advance(ms);
  const winId = Math.floor(clock.now() / 1000);
  if (winId !== currentWindowId) {
    currentWindowId = winId;
    windowAllowed = 0;
  }
  steps += 1;
};

// Invariant: [Module 08 §2.3](../../../modules/08-rate-limiting-load-shedding-and-resilience.md#23-fixed-window-counter-and-the-2-boundary-burst-flaw)
// Within any single fixed window, admitted requests never exceed limit, remaining equals
// limit minus window count, and rejections return retryAfterMs > 0.
export const fixedWindowEnforcesLimit = (): boolean => {
  if (violation) return false;
  return windowAllowed <= 2;
};
