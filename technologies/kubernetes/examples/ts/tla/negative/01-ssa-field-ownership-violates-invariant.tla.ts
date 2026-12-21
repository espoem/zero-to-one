// Seeded-bug spec: applyServerSide never rejects field conflicts, so fieldOwnershipIsSafe must fail (exit 12).
// Bounds: initial replicas in {3, 5}; at most two apply actions; force in {no, yes}; managers in {helm, keda, none}.
// Unmodeled: multi-field conflicts, associative list keys, HTTP transport, resourceVersion races, and more than two field managers.
// Implementation: technologies/kubernetes/examples/ts/lib/kubernetes-model.ts (applyServerSide).
import {
  applyServerSide,
  FieldOwnershipConflictError,
  type K8sObject,
} from './mutants/ssa-ownership-bug.ts';

let obj: K8sObject | null = null;
let replicas: 0 | 3 | 5 = 0;
let owner: 'none' | 'helm' | 'keda' = 'none';
let conflictSeen = false;
let conflictPath = '';
let missedConflict = false;
let steps: 0 | 1 | 2 = 0;

const deployment = (value: 3 | 5): K8sObject => ({
  apiVersion: 'apps/v1',
  kind: 'Deployment',
  metadata: { name: 'app', namespace: 'default' },
  spec: { replicas: value },
});

export const applyHelm = (value: 3 | 5) => {
  if (steps >= 2 || obj !== null) return;
  obj = applyServerSide(null, deployment(value), 'helm');
  replicas = value;
  owner = 'helm';
  conflictSeen = false;
  conflictPath = '';
  steps = 1;
};

export const applyKeda = (value: 3 | 5, force: 'no' | 'yes') => {
  if (steps >= 2 || obj === null || owner !== 'helm') return;
  const expectedConflict = force === 'no' && replicas !== value;
  try {
    obj = applyServerSide(obj, deployment(value), 'keda', { force: force === 'yes' });
    owner = 'keda';
    replicas = value;
    conflictSeen = false;
    conflictPath = '';
  } catch (err) {
    if (err instanceof FieldOwnershipConflictError) {
      conflictSeen = true;
      conflictPath = err.conflicts[0]?.fieldPath ?? '';
    } else {
      throw err;
    }
  }
  if (expectedConflict && !conflictSeen) missedConflict = true;
  steps = (steps + 1) as 0 | 1 | 2;
};

// Invariant: [Module 01 §6.2](../../../../modules/01-declarative-api-and-reconciliation.md#62-the-modern-standard-server-side-apply-ssa)
// A non-forced conflicting apply must be rejected without changing ownership, while every successful apply leaves the recorded owner and spec value aligned.
export const fieldOwnershipIsSafe = (): boolean => {
  if (missedConflict) return false;
  if (conflictSeen && conflictPath !== 'spec.replicas') return false;
  if (obj === null) return owner === 'none' && replicas === 0 && !conflictSeen;
  if (owner === 'none') return false;
  if (obj.spec.replicas !== replicas) return false;
  const mgr = obj.metadata.managedFields?.find((m) => m.manager === owner);
  return mgr !== undefined && mgr.fieldsV1['replicas'] === replicas;
};
