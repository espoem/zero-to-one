// Seeded-bug spec: SlidingWindowCounterLimiter admits limit + 1 requests, so slidingWindowCounterBounded must fail (exit 12).
// Bounds: one key 'k', limit 2, windowMs 1000 ms, clock advance 500|1000 ms, at most 4 steps.
// Unmodeled: multiple keys, concurrent arrival reordering, clock rollback, and Redis sorted-set race conditions.
// Implementation: architecture/system-design/examples/lib/system-design-models.ts (FakeClock, SlidingWindowLogLimiter, SlidingWindowCounterLimiter).
import { FakeClock, SlidingWindowCounterLimiter } from './mutants/sliding-window-counter-bug.ts';
import { SlidingWindowLogLimiter } from '../../lib/system-design-models.ts';

let clock = new FakeClock(0);
let logLimiter = new SlidingWindowLogLimiter(2, 1000, clock);
let counterLimiter = new SlidingWindowCounterLimiter(2, 1000, clock);
let steps = 0;
let acceptedTimestamps: number[] = [];
let logViolation = false;
let counterViolation = false;
let counterWindowId = 0;
let counterAllowedInWindow = 0;
let sawPrevWindowTraffic = false;

export const allowLog = () => {
  if (steps >= 4) return;
  const now = clock.now();
  const res = logLimiter.allow('k');
  const cutoff = now - 1000;
  acceptedTimestamps = acceptedTimestamps.filter((ts) => ts > cutoff);
  if (res.allowed) {
    acceptedTimestamps = [...acceptedTimestamps, now];
    if (res.remaining !== 2 - acceptedTimestamps.length || res.retryAfterMs !== 0) {
      logViolation = true;
    }
  } else {
    if (acceptedTimestamps.length < 2 || res.remaining !== 0 || res.retryAfterMs <= 0) {
      logViolation = true;
    }
  }
  steps += 1;
};

export const allowCounter = () => {
  if (steps >= 4) return;
  const winId = Math.floor(clock.now() / 1000);
  if (winId !== counterWindowId) {
    if (winId - counterWindowId === 1 && counterAllowedInWindow > 0) {
      sawPrevWindowTraffic = true;
    } else if (winId - counterWindowId > 1) {
      sawPrevWindowTraffic = false;
    }
    counterWindowId = winId;
    counterAllowedInWindow = 0;
  }
  const elapsedInCurrent = clock.now() - winId * 1000;
  const res = counterLimiter.allow('k');
  if (res.allowed) {
    counterAllowedInWindow += 1;
    if (res.remaining < 0 || res.remaining >= 2 || res.retryAfterMs !== 0) {
      counterViolation = true;
    }
    if (sawPrevWindowTraffic && elapsedInCurrent === 0 && counterAllowedInWindow > 2) {
      counterViolation = true;
    }
  } else {
    if (res.remaining !== 0 || res.retryAfterMs <= 0) {
      counterViolation = true;
    }
  }
  steps += 1;
};

export const advanceClock = (ms: 500 | 1000) => {
  if (steps >= 4) return;
  clock.advance(ms);
  const cutoff = clock.now() - 1000;
  acceptedTimestamps = acceptedTimestamps.filter((ts) => ts > cutoff);
  steps += 1;
};

// Invariant: [Module 08 §2.4](../../../modules/08-rate-limiting-load-shedding-and-resilience.md#24-sliding-window-log)
// Sliding window log admits at most limit requests in any (now - windowMs, now] interval
// and reports exact remaining capacity and positive retryAfterMs on rejection.
export const slidingWindowLogExact = (): boolean => {
  if (logViolation) return false;
  return acceptedTimestamps.length <= 2;
};

// Invariant: [Module 08 §2.5](../../../modules/08-rate-limiting-load-shedding-and-resilience.md#25-sliding-window-counter)
// Sliding window counter keeps remaining within [0, limit - 1], rejects with retryAfterMs > 0,
// and never admits more than limit requests within one window.
export const slidingWindowCounterBounded = (): boolean => {
  if (counterViolation) return false;
  return counterAllowedInWindow <= 2;
};
