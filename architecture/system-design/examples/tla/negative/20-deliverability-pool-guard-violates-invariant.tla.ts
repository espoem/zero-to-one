// Seeded-bug spec: tryDispatchBatch ignores the open complaint breaker, violating complaintBreakerHaltsMarketingDispatch (exit 12).
// Bounds: marketing pool, bad FBL batches (2 delivered, 1 complaint) and good batches (2 delivered, 0 complaints), maxRollingBatches=2, minSampleForBreaker=2, maxComplaintRate=0.5, at most 4 actions. Unmodeled: real ISP feedback streams, warm-up day progression beyond the default cap, and multiple IP addresses per pool.
// Implementation: architecture/system-design/examples/lib/email-core.ts (DeliverabilityPoolGuard, re-exported by email-models.ts).
import { DeliverabilityPoolGuardBug as DeliverabilityPoolGuard } from './mutants/20-deliverability-pool-guard-bug.ts';

const guard = new DeliverabilityPoolGuard({
  maxComplaintRate: 0.5,
  minSampleForBreaker: 2,
  maxRollingBatches: 2,
});
let history: ('good' | 'bad')[] = [];
let steps = 0;
let dispatched = false;
let lastReason = '';
let expectedOpenAtDispatch = false;

const breakerShouldBeOpen = (): boolean => {
  let complaints = 0;
  for (const batch of history) if (batch === 'bad') complaints += 1;
  const delivered = history.length * 2;
  return delivered >= 2 && complaints / delivered >= 0.5;
};

export const recordBadBatch = () => {
  if (steps >= 4) return;
  guard.recordFblMetrics('marketing', 2, 1);
  history = ([...history, 'bad'] as ('good' | 'bad')[]).slice(-2);
  steps += 1;
};

export const recordGoodBatch = () => {
  if (steps >= 4) return;
  guard.recordFblMetrics('marketing', 2, 0);
  history = ([...history, 'good'] as ('good' | 'bad')[]).slice(-2);
  steps += 1;
};

export const dispatchMarketing = () => {
  if (steps >= 4) return;
  expectedOpenAtDispatch = breakerShouldBeOpen();
  const result = guard.tryDispatchBatch('marketing', 1);
  lastReason = result.reason;
  dispatched = true;
  steps += 1;
};

// Invariant: [Module 20 §4.2](../../../modules/20-distributed-email-service.md#42-dedicated-ip-pools-2-to-6-week-ip-warm-up-and-the--03-fbl-circuit-breaker) — a complaint rate at or above the breaker threshold in the rolling batch window halts dispatch from the affected marketing pool, while a clean window permits dispatch.
export const complaintBreakerHaltsMarketingDispatch = (): boolean => {
  if (!dispatched) return true;
  if (expectedOpenAtDispatch) return lastReason === 'COMPLAINT_BREAKER_OPEN';
  return lastReason === 'OK' || lastReason === 'WARMUP_CAP_EXCEEDED';
};
