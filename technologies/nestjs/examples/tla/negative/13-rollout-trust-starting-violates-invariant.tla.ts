// Seeded-bug spec: the mutant differs in that processes that are still starting count as ready (exit 12).
// Bounds: three processes, one or two extra ones; a new process gets ready at any time, or never, and it can stop being ready again. Unmodeled: crashes of old processes, processes that still finish their requests.
// Implementation: technologies/nestjs/examples/lib/13-rollout.ts (nextStep).
import { nextStep, type Fleet } from './mutants/13-rollout-trust-starting.ts';

let rules = { size: 3, extra: 1 };
let fleet: Fleet = { old: 3, starting: 0, ready: 0 };
let stoppedTooEarly = false;
let isDone = false;

export const chooseExtra = (extra: 1 | 2) => {
  if (fleet.old === 3 && fleet.starting === 0 && fleet.ready === 0) rules = { size: 3, extra };
};

export const release = () => {
  const step = nextStep(fleet, rules);
  isDone = step === 'done';
  if (step === 'start new') fleet = { ...fleet, starting: fleet.starting + 1 };
  if (step === 'stop old') {
    fleet = { ...fleet, old: fleet.old - 1 };
    if (fleet.old + fleet.ready < rules.size) stoppedTooEarly = true;
  }
};

export const newProcessIsReady = () => {
  if (fleet.starting === 0) return;
  fleet = { ...fleet, starting: fleet.starting - 1, ready: fleet.ready + 1 };
};

export const newProcessFails = () => {
  if (fleet.ready === 0) return;
  fleet = { ...fleet, starting: fleet.starting + 1, ready: fleet.ready - 1 };
  isDone = false;
};

// Invariant: [Module 13 §4](../../../modules/13-testing-observability-and-deployment.md#4-a-release-without-a-break) — the release never stops a process that is still needed.
export const enoughAnswer = (): boolean => !stoppedTooEarly;

// Invariant: [Module 13 §4](../../../modules/13-testing-observability-and-deployment.md#4-a-release-without-a-break) — the number of processes stays below the limit.
export const notTooMany = (): boolean =>
  fleet.old + fleet.starting + fleet.ready <= rules.size + rules.extra;

// Invariant: [Module 13 §4](../../../modules/13-testing-observability-and-deployment.md#4-a-release-without-a-break) — the release ends only when all new processes answer.
export const endsComplete = (): boolean =>
  !isDone || (fleet.old === 0 && fleet.ready === rules.size);
