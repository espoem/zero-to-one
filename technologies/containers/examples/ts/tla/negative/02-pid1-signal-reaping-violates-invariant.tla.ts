// Seeded-bug spec: shell-form sendSignal forwards SIGTERM instead of ignoring it, so pid1SignalAndReapBoundaryHolds must fail (exit 12).
// Bounds: initType in {exec-form, shell-form, tini-init}; at most 3 actions per run.
// Unmodeled: signals other than SIGTERM/SIGKILL, deep process fan-out beyond one worker, PID wrap-around, and kernel scheduling.
// Implementation: technologies/containers/examples/ts/lib/containers-model.ts (ContainerProcessTree).
import { ContainerProcessTree } from './mutants/pid1-reap-bug.ts';

type InitType = 'exec-form' | 'shell-form' | 'tini-init';

let lastStopInit: 'none' | InitType = 'none';
let stopOutcome: 'unset' | 'exit-0' | 'exit-137' | 'other' = 'unset';
let lastReapInit: 'none' | InitType = 'none';
let reapOutcome: 'unset' | 'reaped-0' | 'reaped-2' | 'other' = 'unset';
let steps: 0 | 1 | 2 | 3 = 0;

export const stopContainer = (initType: InitType) => {
  if (steps >= 3) return;
  const tree = new ContainerProcessTree(initType);
  const result = tree.simulateStopTimeout(10);
  lastStopInit = initType;
  stopOutcome = result.exitCode === 0 ? 'exit-0' : result.exitCode === 137 ? 'exit-137' : 'other';
  steps = (steps + 1) as 0 | 1 | 2 | 3;
};

export const reapOrphans = (initType: InitType) => {
  if (steps >= 3) return;
  const tree = new ContainerProcessTree(initType);
  const parentPid = initType === 'exec-form' ? 1 : 2;
  const workerPid = tree.spawn(parentPid, 'worker');
  tree.exit(parentPid, 0);
  tree.exit(workerPid, 0);
  const reaped = tree.reapZombies();
  lastReapInit = initType;
  reapOutcome = reaped.length === 0 ? 'reaped-0' : reaped.length === 2 ? 'reaped-2' : 'other';
  steps = (steps + 1) as 0 | 1 | 2 | 3;
};

// Invariant: [Module 02 §3](../../../../modules/02-linux-namespaces.md#3-pid-1-semantics-signals-and-the-zombie-reaping-problem)
// Shell-form PID 1 ignores SIGTERM and ends at 137 after grace expiry, exec-form and tini exit 0, and only tini reaps both orphan zombies.
export const pid1SignalAndReapBoundaryHolds = (): boolean => {
  if (lastStopInit === 'shell-form' && stopOutcome !== 'exit-137') return false;
  if (lastStopInit === 'exec-form' && stopOutcome !== 'exit-0') return false;
  if (lastStopInit === 'tini-init' && stopOutcome !== 'exit-0') return false;
  if (lastReapInit === 'shell-form' && reapOutcome !== 'reaped-0') return false;
  if (lastReapInit === 'exec-form' && reapOutcome !== 'reaped-0') return false;
  if (lastReapInit === 'tini-init' && reapOutcome !== 'reaped-2') return false;
  return true;
};
