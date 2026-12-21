// Seeded-bug spec: liveness and readiness ignore the startup gate, so startupGateHolds must fail (exit 12).
// Bounds: probe outcomes in {ok, fail}; at most 5 probe actions on one container with a startup probe and failureThreshold 3.
// Unmodeled: real probe timers, initialDelaySeconds, HTTP/gRPC transport, sidecar containers, and multiple replicas.
// Implementation: technologies/kubernetes/examples/ts/lib/kubernetes-model.ts (PodProbeStateMachine).
import { PodProbeStateMachine } from './mutants/probe-gate-bug.ts';

let machine = new PodProbeStateMachine(true, { failureThreshold: 3 });
let steps: 0 | 1 | 2 | 3 | 4 | 5 = 0;

export const probeStartup = (outcome: 'ok' | 'fail') => {
  if (steps >= 5) return;
  machine.stepProbe('startup', outcome === 'ok');
  steps = (steps + 1) as 0 | 1 | 2 | 3 | 4 | 5;
};

export const probeLiveness = (outcome: 'ok' | 'fail') => {
  if (steps >= 5) return;
  machine.stepProbe('liveness', outcome === 'ok');
  steps = (steps + 1) as 0 | 1 | 2 | 3 | 4 | 5;
};

export const probeReadiness = (outcome: 'ok' | 'fail') => {
  if (steps >= 5) return;
  machine.stepProbe('readiness', outcome === 'ok');
  steps = (steps + 1) as 0 | 1 | 2 | 3 | 4 | 5;
};

// Invariant: [Module 04 §3.2](../../../../modules/04-pods-and-workloads.md#32-formal-execution-rules)
// While the startup probe has not passed, liveness failures cannot restart the container and readiness cannot mark it ready.
export const startupGateHolds = (): boolean => {
  if (!machine.startupPassed) {
    if (machine.restartCount > 0) return false;
    if (machine.isReady) return false;
  }
  return true;
};
