// Seeded-bug spec: tryAcquire skips the USD budget check, allowing spend above maxSpendUsdPerWindow (exit 12).
// Bounds: one fixed 1000 ms window at clock 0, per-tenant ceilings maxRequests=4, maxTokens=10, maxSpendUsd=1; tenants a|b; unit-cost acquisitions (1 token, USD 1); at most 4 actions including a backend outage toggle. Unmodeled: wall-clock window rollover, real Redis latency, concurrent goroutines, and fractional token/cost estimates.
// Implementation: architecture/system-design/examples/lib/reliable-ai-core.ts (DualDimensionRateLimiter, re-exported by reliable-ai-models.ts).
import { DualDimensionRateLimiterBug as DualDimensionRateLimiter } from './mutants/25-dual-dimension-rate-limiter-bug.ts';

const limiter = new DualDimensionRateLimiter({
  windowMs: 1000,
  maxRequestsPerWindow: 4,
  maxTokensPerWindow: 10,
  maxSpendUsdPerWindow: 1,
  nowMs: () => 0,
});
let acceptedCostA = 0;
let acceptedCostB = 0;
let steps = 0;
let outage = false;
let outageAtLastAcquire = false;
let lastAllowed = false;

export const acquire = (tenant: 'a' | 'b') => {
  if (steps >= 4) return;
  const result = limiter.tryAcquire({
    authenticatedTenantId: tenant,
    estimatedTokens: 1,
    estimatedCostUsd: 1,
  });
  if (result.allowed) {
    if (tenant === 'a') acceptedCostA += 1;
    else acceptedCostB += 1;
  }
  outageAtLastAcquire = outage;
  lastAllowed = result.allowed;
  steps += 1;
};

export const disableBackend = () => {
  if (steps >= 4 || outage) return;
  outage = true;
  limiter.setBackendAvailable(false);
  steps += 1;
};

// Invariant: [Module 25 §4.1](../../../modules/25-reliable-ai-systems.md#41-atomic-dual-dimension-rate-limiting-rpm--tpm--usd-and-priority-queues) — per-tenant USD spend never exceeds maxSpendUsdPerWindow atomically, and an unavailable limiter backend fails closed.
export const dualDimensionLimiterBoundsHold = (): boolean => {
  if (acceptedCostA > 1 || acceptedCostB > 1) return false;
  if (outageAtLastAcquire && lastAllowed) return false;
  return true;
};
