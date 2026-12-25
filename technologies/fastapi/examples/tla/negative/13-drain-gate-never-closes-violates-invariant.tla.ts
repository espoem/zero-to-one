// Seeded-bug spec: the mutant differs in that the last work does not close the gate (exit 12).
// Bounds: at most three pieces of work, one stop signal that can come twice. Unmodeled: the time limit after which the server cuts the rest.
// Implementation: technologies/fastapi/examples/lib/13-drain-gate.ts (enter, leave, stop).
import { enter, leave, openGate, stop, type Gate } from './mutants/13-drain-gate-never-closes.ts';

let gate: Gate = openGate;
let running = 0;
let begun = 0;
let stopped = false;
let begunAfterStop = 0;

export const begin = () => {
  if (begun === 3) return;
  const next = enter(gate);
  if (!next) return;
  gate = next;
  begun += 1;
  running += 1;
  if (stopped) begunAfterStop += 1;
};

export const end = () => {
  if (running === 0) return;
  gate = leave(gate);
  running -= 1;
};

export const signal = () => {
  gate = stop(gate);
  stopped = true;
};

// Invariant: [Module 13 §3](../../../modules/13-deployment-and-performance.md#3-a-stop-that-nobody-notices) — the resources are closed only when nothing uses them.
export const nothingIsCut = (): boolean => gate.state !== 'closed' || running === 0;

// Invariant: [Module 13 §3](../../../modules/13-deployment-and-performance.md#3-a-stop-that-nobody-notices) — no work begins after the signal.
export const nothingNew = (): boolean => begunAfterStop === 0;

// Invariant: [Module 13 §3](../../../modules/13-deployment-and-performance.md#3-a-stop-that-nobody-notices) — a process without work does not wait.
export const noEmptyWait = (): boolean => !stopped || running > 0 || gate.state === 'closed';
