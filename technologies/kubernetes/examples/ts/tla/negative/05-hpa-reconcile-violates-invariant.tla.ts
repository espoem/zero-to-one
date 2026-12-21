// Seeded-bug spec: the mutant inverts the minReplicas lower clamp with Math.min(min, ...), so hpaClampsToConfiguredBounds must fail (exit 12).
// Bounds: metric states in {empty, busy}; allowZero in {no, yes}; maxReplicas 4; at most 4 reconcile actions.
// Unmodeled: stabilization windows, tolerance band, missing-metric errors, multiple metrics, and behavior policies.
// Implementation: technologies/kubernetes/examples/ts/lib/kubernetes-model.ts (calculateHpaDesiredReplicas).
import { calculateHpaDesiredReplicas } from './mutants/hpa-min-clamp-bug.ts';

let replicas: 0 | 1 | 2 | 4 = 1;
let minFloor: 0 | 1 = 1;
let steps: 0 | 1 | 2 | 3 | 4 = 0;

export const reconcile = (metric: 'empty' | 'busy', allowZero: 'no' | 'yes') => {
  if (steps >= 4) return;
  const minReplicas: 0 | 1 = allowZero === 'yes' ? 0 : 1;
  const desired = calculateHpaDesiredReplicas({
    currentReplicas: replicas,
    currentMetricValue: metric === 'empty' ? 0 : 80,
    targetMetricValue: 50,
    minReplicas,
    maxReplicas: 4,
    podHasRequest: true,
  });
  if (desired === 0 || desired === 1 || desired === 2 || desired === 4) replicas = desired;
  minFloor = minReplicas;
  steps = (steps + 1) as 0 | 1 | 2 | 3 | 4;
};

// Invariant: [Module 05 §6](../../../../modules/05-configuration-resources-and-autoscaling.md#6-formal-algorithm-horizontal-pod-autoscaler-reconcile-loop)
// Desired replicas stay within maxReplicas and never drop below the configured minReplicas floor, including after scaling to zero.
export const hpaClampsToConfiguredBounds = (): boolean => {
  if (replicas > 4) return false;
  if (minFloor === 1 && replicas === 0) return false;
  return true;
};
