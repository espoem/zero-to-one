// Seeded-bug negative spec: processInterruptionNotice ignores the notice and leaves the worker PENDING (expected exit 12).
// Bounds: one spot instance lifecycle; notice flag in {false, true}; at most 3 transitions.
// Unmodeled: 30-second GCP/Azure preemption windows, checkpoint retries, IMDS polling latency, multiple instances.
// Implementation: architecture/cloud-foundations/examples/lib/06-compute-models.ts (processInterruptionNotice).
import {
  processInterruptionNotice,
  type SpotInstanceLifecycle,
} from './mutants/06-compute-spot-ignores-notice.ts';

let instance: SpotInstanceLifecycle = {
  instanceId: 'i-spot-1',
  interruptionNoticeReceived: false,
  timeRemainingSeconds: 0,
  drainingStatus: 'PENDING',
};
let noticeObserved = false;
let steps = 0;

export function receiveNotice(received: boolean): void {
  if (steps >= 3 || noticeObserved) return;
  instance = processInterruptionNotice({
    ...instance,
    interruptionNoticeReceived: received,
  });
  if (received) noticeObserved = true;
  steps += 1;
}

export function finishDraining(): void {
  if (steps >= 3 || instance.drainingStatus !== 'DRAINING') return;
  instance = { ...instance, drainingStatus: 'TERMINATED', timeRemainingSeconds: 0 };
  steps += 1;
}

// Invariant: [Module 06 §4](../../../modules/06-compute-models.md#4-spot-and-preemptible-interruption-handling)
// A received interruption notice moves the worker into DRAINING with the full 120-second warning window, termination is reachable only after draining, and no notice leaves the worker PENDING.
export function noticeTransitionsToDraining(): boolean {
  if (instance.drainingStatus === 'DRAINING') {
    return instance.interruptionNoticeReceived && instance.timeRemainingSeconds === 120;
  }
  if (instance.drainingStatus === 'TERMINATED') {
    return noticeObserved;
  }
  return !noticeObserved && !instance.interruptionNoticeReceived;
}
