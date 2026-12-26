// Seeded-bug spec: SIGKILL changes the exit code of an ended process (exit 12).
// Bounds: a container with PID 1, its application and at most one more process, for each kind of init process, at most 5 actions, and any number of reaps.
// Unmodeled: tini ends when its child ends, the option -g of tini, handlers that ignore a signal, and nested PID namespaces.
// Implementation: technologies/containers/examples/ts/lib/containers-model.ts (ContainerProcessTree).
import { ContainerProcessTree, type InitType } from './mutants/02-pid1-rewrites-exit-codes.ts';

let tree = new ContainerProcessTree('tini-init');
let steps = 0;
let changedExitCode = false;
let wrongTarget = false;

export const start = (initType: InitType) => {
  if (steps > 0) return;
  steps += 1;
  tree = new ContainerProcessTree(initType);
};

export const spawnWorker = () => {
  const parent = tree.initType === 'exec-form' ? 1 : 2;
  if (steps >= 5 || tree.processes.size >= 3 || tree.processes.get(parent)?.isZombie !== false)
    return;
  steps += 1;
  tree.spawn(parent, 'worker');
};

export const exit = (pid: 1 | 2 | 3) => {
  if (steps >= 5 || tree.processes.get(pid)?.isZombie !== false) return;
  steps += 1;
  tree.exit(pid, 0);
  if (tree.processes.get(pid)!.exitCode !== 0) changedExitCode = true;
};

export const signal = (name: 'SIGTERM' | 'SIGKILL') => {
  if (steps >= 5) return;
  steps += 1;
  const before = [...tree.processes.values()].filter((p) => p.isZombie).map((p) => ({ ...p }));
  const alive = tree.processes.get(2)?.isZombie === false;
  const { forwardedTo } = tree.sendSignal(name);
  if (before.some((p) => tree.processes.get(p.pid)!.exitCode !== p.exitCode)) {
    changedExitCode = true;
  }
  if (tree.initType === 'tini-init' && name === 'SIGTERM') {
    if (forwardedTo.join(',') !== (alive ? '2' : '')) wrongTarget = true;
  }
};

export const reap = () => {
  tree.reapZombies();
};

// Invariant: [Module 02 §3](../../../../modules/02-linux-namespaces.md#3-pid-1-semantics-signals-and-the-zombie-reaping-problem)
// When PID 1 has ended, no process of the namespace lives.
export const nothingOutlivesPid1 = (): boolean =>
  !tree.processes.get(1)!.isZombie || [...tree.processes.values()].every((p) => p.isZombie);

// Invariant: [Module 02 §3](../../../../modules/02-linux-namespaces.md#3-pid-1-semantics-signals-and-the-zombie-reaping-problem)
// A process that has ended keeps its exit code, also when the rest is killed later.
export const endedProcessKeepsItsExitCode = (): boolean => !changedExitCode;

// Invariant: [Module 02 §3](../../../../modules/02-linux-namespaces.md#3-pid-1-semantics-signals-and-the-zombie-reaping-problem)
// Tini sends SIGTERM to the child that it started and not to adopted orphans.
export const tiniSignalsOnlyItsChild = (): boolean => !wrongTarget;
