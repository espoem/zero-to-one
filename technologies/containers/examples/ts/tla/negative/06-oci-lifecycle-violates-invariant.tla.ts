// Seeded-bug spec: kill does not transition the container to stopped, so ociLifecycleBoundaryHolds must fail (exit 12).
// Bounds: operations in {create, start, kill, doubleStart}; at most 2 operations per run.
// Unmodeled: hook execution, force delete of running containers, async poststart failures, and cgroup cleanup.
// Implementation: technologies/containers/examples/ts/lib/containers-model.ts (OciRuntimeContainer).
import { OciRuntimeContainer } from './mutants/oci-lifecycle-bug.ts';

type Operation = 'create' | 'start' | 'kill' | 'doubleStart';

let lastOp: 'none' | Operation = 'none';
let observedState: 'unset' | 'creating' | 'created' | 'running' | 'stopped' | 'other' = 'unset';
let rejected: 'unset' | 'yes' | 'no' = 'unset';
let steps: 0 | 1 | 2 = 0;

const createdContainer = (): OciRuntimeContainer => {
  const container = new OciRuntimeContainer('c1', '/bundles/c1');
  container.create();
  return container;
};

const runningContainer = (): OciRuntimeContainer => {
  const container = createdContainer();
  container.start();
  return container;
};

export const runOperation = (operation: Operation) => {
  if (steps >= 2) return;
  lastOp = operation;
  rejected = 'unset';
  if (operation === 'create') {
    const container = new OciRuntimeContainer('c2', '/bundles/c2');
    container.create();
    observedState = container.state;
  } else if (operation === 'start') {
    const container = createdContainer();
    container.start();
    observedState = container.state;
  } else if (operation === 'kill') {
    const container = runningContainer();
    container.kill('SIGTERM');
    observedState = container.state;
  } else {
    const container = runningContainer();
    try {
      container.start();
      rejected = 'no';
    } catch {
      rejected = 'yes';
    }
    observedState = container.state;
  }
  if (
    observedState !== 'creating' &&
    observedState !== 'created' &&
    observedState !== 'running' &&
    observedState !== 'stopped'
  ) {
    observedState = 'other';
  }
  steps = (steps + 1) as 0 | 1 | 2;
};

// Invariant: [Module 06 §3](../../../../modules/06-oci-runtime-spec-and-runtimes.md#3-the-container-lifecycle-state-machine)
// Create reaches created, start reaches running, kill reaches stopped, and a second start on a running container is rejected while staying running.
export const ociLifecycleBoundaryHolds = (): boolean => {
  if (lastOp === 'create') return observedState === 'created';
  if (lastOp === 'start') return observedState === 'running';
  if (lastOp === 'kill') return observedState === 'stopped';
  if (lastOp === 'doubleStart') return observedState === 'running' && rejected === 'yes';
  return true;
};
