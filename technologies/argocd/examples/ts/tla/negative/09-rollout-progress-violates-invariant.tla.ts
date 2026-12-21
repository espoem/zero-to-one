// Seeded-bug spec: a Failed analysis no longer aborts, so failedAnalysisAbortsAndWeightResets must fail (exit 12).
// Bounds: weight in {0, 10, 50, 100}; analysis in {Successful, Running, Failed}; at most 4 step evaluations per run.
// Unmodeled: pause timers, multiple analysis metrics and failureLimit counters, traffic routing providers, and ReplicaSet replica scaling.
// Implementation: technologies/argocd/examples/ts/lib/argocd-model.ts (evaluateRolloutStep).
import { evaluateRolloutStep } from './mutants/rollout-step-bug.ts';

type Weight = 0 | 10 | 50 | 100;
type NextWeight = 10 | 50 | 100;
type Status = 'Progressing' | 'Promoted' | 'Aborted';
type Analysis = 'Successful' | 'Running' | 'Failed';

let weight: Weight = 0;
let status: Status = 'Progressing';
let lastAnalysis: 'none' | Analysis = 'none';
let steps: 0 | 1 | 2 | 3 | 4 = 0;

export const evaluateStep = (analysis: Analysis, nextWeight: NextWeight) => {
  if (steps >= 4) return;
  if (status === 'Promoted' || status === 'Aborted') return;
  const result = evaluateRolloutStep(weight, nextWeight, analysis);
  weight =
    result.nextWeight === 0
      ? 0
      : result.nextWeight === 10
        ? 10
        : result.nextWeight === 50
          ? 50
          : 100;
  status = result.status;
  lastAnalysis = analysis;
  steps = (steps + 1) as 0 | 1 | 2 | 3 | 4;
};

// Invariant: [Module 09 §4](../../../../modules/09-progressive-delivery-argo-rollouts.md#4-formal-definitions--canary-convergence-mathematics)
// A failed analysis aborts to weight 0; promotion is reachable only at weight 100; aborted and promoted weights stay consistent.
export const failedAnalysisAbortsAndWeightResets = (): boolean => {
  if (lastAnalysis === 'Failed') {
    return status === 'Aborted' && weight === 0;
  }
  if (weight === 100 && status !== 'Promoted') return false;
  if (status === 'Promoted' && weight !== 100) return false;
  if (status === 'Aborted' && weight !== 0) return false;
  return true;
};
