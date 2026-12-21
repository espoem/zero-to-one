// Seeded bug: refill forgets the capacity cap, allowing bursts larger than bucket depth after idle.
// Bounds: one token bucket (capacity 3 tokens, refill 2 tokens/s), clock instants {0, 500, 1000, 2000} ms non-decreasing, at most 5 admissions.
// Unmodeled: variable packet costs > 1, multiple buckets/tenants, clock rollback, and distributed token sharing.
// Implementation: architecture/networking/examples/lib/07-congestion.ts (TokenBucket).
import { TokenBucket } from './mutants/07-congestion-unbounded-bucket.ts';

const bucket = new TokenBucket(3, 2, 0);
let nowMs = 0;
let steps = 0;
let allowedCount = 0;
let burstAt: number | null = null;
let burstAllowed = 0;

export const admit = (now: 0 | 500 | 1000 | 2000) => {
  if (steps >= 5 || now < nowMs) return;
  const ok = bucket.allow(now);
  if (now === burstAt) {
    if (ok) burstAllowed += 1;
  } else {
    burstAt = now;
    burstAllowed = ok ? 1 : 0;
  }
  if (ok) allowedCount += 1;
  nowMs = now;
  steps += 1;
};

// Invariant: [Module 07 §7](../../../modules/07-congestion-control.md#token-bucket-vs-leaky-bucket-mechanics)
// Tokens stay within [0, capacity], a single instant admits at most capacity packets, and cumulative admissions never exceed B + r*T.
export const tokenBucketBoundsBurstAndRate = (): boolean => {
  const available = bucket.availableTokens();
  if (available < 0 || available > 3) return false;
  if (burstAllowed > 3) return false;
  return allowedCount <= 3 + 2 * (nowMs / 1000);
};
