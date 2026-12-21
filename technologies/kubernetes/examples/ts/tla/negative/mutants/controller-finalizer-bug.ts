// Faithful copy of ControllerReconciler from technologies/kubernetes/examples/ts/lib/kubernetes-model.ts
// with one seeded bug: the deletion branch never removes the finalizer.
export interface ObjectMeta {
  name: string;
  namespace?: string;
  deletionTimestamp?: string;
  finalizers?: string[];
  annotations?: Record<string, string>;
  labels?: Record<string, string>;
}

export interface K8sObject<TSpec = any, TStatus = any> {
  apiVersion: string;
  kind: string;
  metadata: ObjectMeta;
  spec?: TSpec;
  status?: TStatus;
}

export interface ReconcileResult {
  requeue?: boolean;
  requeueAfterSeconds?: number;
}

export class ControllerReconciler<T extends K8sObject> {
  public reconcileCalls = 0;

  async reconcile(object: T, deleteHandler?: () => Promise<void>): Promise<ReconcileResult> {
    this.reconcileCalls++;

    if (object.metadata.deletionTimestamp) {
      if (object.metadata.finalizers && object.metadata.finalizers.length > 0) {
        if (deleteHandler) {
          await deleteHandler();
        }
        // Seeded bug: finalizers are left in place, keeping the object stuck Terminating.
      }
      return { requeue: false };
    }

    return { requeue: false };
  }
}
