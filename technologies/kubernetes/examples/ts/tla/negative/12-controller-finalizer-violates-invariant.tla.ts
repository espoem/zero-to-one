// Seeded-bug spec: the mutant never clears finalizers on deletion, so deletedObjectFinalizerCleared must fail (exit 12).
// Bounds: one custom resource object; at most 3 actions among startDelete, reconcileNormal, reconcileDeleted.
// Unmodeled: async external delete handlers, retry backoff, workqueue deduplication, multiple finalizers, and API conflicts.
// Implementation: technologies/kubernetes/examples/ts/lib/kubernetes-model.ts (ControllerReconciler).
import { ControllerReconciler, type K8sObject } from './mutants/controller-finalizer-bug.ts';

const reconciler = new ControllerReconciler<K8sObject>();
let obj: K8sObject = {
  apiVersion: 'database.example.com/v1alpha1',
  kind: 'PostgresCluster',
  metadata: { name: 'prod-pg', namespace: 'db' },
  spec: { size: '100Gi' },
};
let deletionReconciled = false;
let steps: 0 | 1 | 2 | 3 = 0;

export const startDelete = () => {
  if (steps >= 3 || obj.metadata.deletionTimestamp !== undefined) return;
  obj = {
    ...obj,
    metadata: {
      ...obj.metadata,
      deletionTimestamp: '2026-11-07T12:00:00Z',
      finalizers: ['database.example.com/cloud-disks-cleanup'],
    },
  };
  steps = (steps + 1) as 0 | 1 | 2 | 3;
};

export const reconcileNormal = () => {
  if (steps >= 3) return;
  void reconciler.reconcile(obj);
  steps = (steps + 1) as 0 | 1 | 2 | 3;
};

export const reconcileDeleted = () => {
  if (steps >= 3 || obj.metadata.deletionTimestamp === undefined) return;
  void reconciler.reconcile(obj);
  deletionReconciled = true;
  steps = (steps + 1) as 0 | 1 | 2 | 3;
};

// Invariant: [Module 12 §5.2](../../../../modules/12-extending-kubernetes-crds-operators-helm.md#52-finalizers-pre-delete-lifecycle-hooks)
// Reconcile on a deleted object with a finalizer clears that finalizer so the API server can finish deletion.
export const deletedObjectFinalizerCleared = (): boolean => {
  if (!deletionReconciled) return true;
  return (obj.metadata.finalizers?.length ?? 0) === 0;
};
