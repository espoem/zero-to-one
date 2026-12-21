// Seeded-bug spec: route uses autoApproveThreshold as the fail-closed cutoff, misrouting the mid fixture to FAIL_CLOSED instead of HITL_QUEUE (exit 12).
// Bounds: fixed routing thresholds hitlQueue=0.4, escalateModel=0.6, autoApprove=0.9, humanReviewCost=1, escalationCost=0.2, maxHitlQueueDepth=2, calibrationTemperature=1; four signal fixtures (low, mid, high, irreversible-high); at most 1 route action. Unmodeled: real LLM score distributions, queue arrival interleavings, auditing overrides after routing, and cost drift.
// Implementation: architecture/system-design/examples/lib/reliable-ai-core.ts (ConfidenceHitlRouter, re-exported by reliable-ai-models.ts).
import { ConfidenceHitlRouterBug as ConfidenceHitlRouter } from './mutants/25-confidence-hitl-router-bug.ts';

type Fixture = 'low' | 'mid' | 'high' | 'irreversible';
const router = new ConfidenceHitlRouter({
  hitlQueueThreshold: 0.4,
  escalateModelThreshold: 0.6,
  autoApproveThreshold: 0.9,
  humanReviewCostUsd: 1,
  escalationModelCostUsd: 0.2,
  maxHitlQueueDepth: 2,
  calibrationTemperature: 1,
});
let routed = false;
let fixture: Fixture = 'low';
let bucket = '';

export const route = (kind: Fixture) => {
  if (routed) return;
  fixture = kind;
  const decision = router.route(
    kind === 'low'
      ? { logprobScore: 0.001, verifierAgreement: 0.001, errorImpactUsd: 10 }
      : kind === 'mid'
        ? { logprobScore: 0.5, verifierAgreement: 0.5, errorImpactUsd: 10 }
        : kind === 'high'
          ? { logprobScore: 0.999, verifierAgreement: 0.999, errorImpactUsd: 0.1 }
          : {
              logprobScore: 0.999,
              verifierAgreement: 0.999,
              errorImpactUsd: 0.1,
              irreversibleAction: true,
            },
  );
  bucket = decision.bucket;
  routed = true;
};

// Invariant: [Module 25 §3.3](../../../modules/25-reliable-ai-systems.md#33-cost-matrix-uncertainty-routing-and-capacity-bounded-hitl-architecture) — calibrated uncertainty routes each fixture into its mandated bucket (low confidence fail-closed, mid confidence human review, high confidence auto-approve, and irreversible actions always to human review), with the queue bounded by maxHitlQueueDepth.
export const hitlRoutingBucketsHold = (): boolean => {
  const metrics = router.getMetrics();
  if (metrics.totalRouted !== (routed ? 1 : 0)) return false;
  if (metrics.currentHitlQueueDepth < 0 || metrics.currentHitlQueueDepth > 2) return false;
  if (!routed) return true;
  if (fixture === 'low') return bucket === 'FAIL_CLOSED';
  if (fixture === 'mid') return bucket === 'HITL_QUEUE';
  if (fixture === 'high') return bucket === 'AUTO_APPROVE';
  return bucket === 'HITL_QUEUE';
};
