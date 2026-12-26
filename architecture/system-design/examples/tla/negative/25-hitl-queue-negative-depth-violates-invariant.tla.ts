// Seeded-bug spec: a negative depth lets too many requests into the queue (exit 12).
// Bounds: a review queue with 2 places, certain and irreversible requests only, reviews of 1 or 2 requests, at most 5 actions.
// Unmodeled: the time of a review, priorities, requests that end without a review, and the other routes (see 25-confidence-hitl-router).
// Implementation: architecture/system-design/examples/lib/reliable-ai-core.ts (ConfidenceHitlRouter).
import { ConfidenceHitlRouter } from './mutants/hitl-queue-negative-depth.ts';

let router = new ConfidenceHitlRouter({
  hitlQueueThreshold: 0.4,
  escalateModelThreshold: 0.6,
  autoApproveThreshold: 0.9,
  humanReviewCostUsd: 1,
  escalationModelCostUsd: 0.2,
  maxHitlQueueDepth: 2,
  calibrationTemperature: 1,
});
let waiting = 0;
let audits = 0;
let overrides = 0;
let steps = 0;
let wrongRoute = false;

export const requestIrreversibleAction = () => {
  if (steps >= 5) return;
  steps += 1;
  const { bucket } = router.route({
    logprobScore: 0.999,
    verifierAgreement: 0.999,
    errorImpactUsd: 0.1,
    irreversibleAction: true,
  });
  if (bucket !== (waiting < 2 ? 'HITL_QUEUE' : 'FAIL_CLOSED')) wrongRoute = true;
  if (bucket === 'HITL_QUEUE') waiting += 1;
};

export const review = (count: 1 | 2) => {
  if (steps >= 5) return;
  steps += 1;
  router.drainHitlQueue(count);
  waiting = Math.max(0, waiting - count);
};

export const audit = (overridden: boolean) => {
  if (steps >= 5) return;
  steps += 1;
  router.recordHumanAuditOutcome(overridden);
  audits += 1;
  if (overridden) overrides += 1;
};

// Invariant: [Module 25 §3.3](../../../modules/25-reliable-ai-systems.md#33-cost-matrix-uncertainty-routing-and-capacity-bounded-hitl-architecture)
// An irreversible action goes to a human while the queue has a free place. When the queue is full, the action is refused and never approved automatically.
export const irreversibleActionNeedsAFreePlace = (): boolean =>
  !wrongRoute && router.getMetrics().currentHitlQueueDepth === waiting;

// Invariant: [Module 25 §3.3](../../../modules/25-reliable-ai-systems.md#33-cost-matrix-uncertainty-routing-and-capacity-bounded-hitl-architecture)
// The override rate is the share of the audited decisions that a human changed.
export const overrideRateCountsAudits = (): boolean =>
  router.getMetrics().overrideRate === (audits === 0 ? 0 : Number((overrides / audits).toFixed(4)));
