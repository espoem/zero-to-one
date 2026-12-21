// Seeded-bug spec: calculateDrift ignores ignorePaths, so replicaDriftIgnoreSemantics must fail (exit 12).
// Bounds: live spec.replicas in {3, 5}; ignore mode in {none, replicas}; at most 3 observe/self-heal actions per run.
// Unmodeled: multiple drifted fields, Kubernetes watch delivery, syncPolicy.selfHeal gating, and admission webhook mutation timing.
// Implementation: technologies/argocd/examples/ts/lib/argocd-model.ts (calculateDrift).
import { calculateDrift } from './mutants/drift-ignore-bug.ts';

type LiveReplicas = 3 | 5;
type IgnoreMode = 'none' | 'replicas';
type LastMode = 'unseen' | IgnoreMode;

const desired = { spec: { replicas: 3 } };

let liveReplicas: LiveReplicas = 5;
let lastMode: LastMode = 'unseen';
let observedOutOfSync = false;
let actionsTaken: 0 | 1 | 2 | 3 = 0;

export const observe = (mode: IgnoreMode) => {
  if (actionsTaken >= 3) return;
  const live = { spec: { replicas: liveReplicas } };
  const ignore = mode === 'replicas' ? ['/spec/replicas'] : [];
  const result = calculateDrift(desired, live, ignore);
  lastMode = mode;
  observedOutOfSync = result.isOutOfSync;
  actionsTaken = (actionsTaken + 1) as 0 | 1 | 2 | 3;
};

export const selfHeal = () => {
  if (actionsTaken >= 3) return;
  if (observedOutOfSync) {
    liveReplicas = 3;
    observedOutOfSync = false;
  }
  actionsTaken = (actionsTaken + 1) as 0 | 1 | 2 | 3;
};

// Invariant: [Module 05 §2](../../../../modules/05-drift-reconciliation-and-app-of-apps.md#2-deep-dive-into-reconciliation-patterns)
// Ignoring /spec/replicas must suppress a replica-only drift, while observing without ignore must detect live replicas 5 as OutOfSync.
export const replicaDriftIgnoreSemantics = (): boolean => {
  if (lastMode === 'replicas' && observedOutOfSync) return false;
  if (lastMode === 'none' && liveReplicas === 5 && !observedOutOfSync) return false;
  return true;
};
