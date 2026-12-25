// Seeded-bug spec: the mutant differs in that a new task goes to the front of the queue (exit 12).
// Bounds: one place; tasks 1 to 3; at most six steps. Unmodeled: how long a task runs, a time limit for the wait.
// Implementation: technologies/fastapi/examples/lib/05-limiter.ts (enter, leave).
import {
  enter,
  leave,
  newLimiter,
  type Limiter,
} from './mutants/05-limiter-queue-from-the-front.ts';

let state: Limiter = newLimiter(1);
let arrivals: number[] = [];
let steps = 0;

export const arrive = (task: 1 | 2 | 3) => {
  if (steps === 6 || arrivals.includes(task)) return;
  steps += 1;
  arrivals = [...arrivals, task];
  state = enter(state, task);
};

export const finishOrGiveUp = (task: 1 | 2 | 3) => {
  if (steps === 6 || !arrivals.includes(task)) return;
  steps += 1;
  arrivals = arrivals.filter((other) => other !== task);
  state = leave(state, task);
};

// Invariant: [Module 05 §4](../../../modules/05-async-and-sync-boundaries.md#4-a-limit-for-work-at-the-same-time) — never more tasks work than the limit allows.
export const withinLimit = (): boolean => state.active.length <= state.limit;

// Invariant: [Module 05 §4](../../../modules/05-async-and-sync-boundaries.md#4-a-limit-for-work-at-the-same-time) — nobody waits while a place is free.
export const noPlaceIsWasted = (): boolean =>
  state.waiting.length === 0 || state.active.length >= state.limit;

// Invariant: [Module 05 §4](../../../modules/05-async-and-sync-boundaries.md#4-a-limit-for-work-at-the-same-time) — a task that waits has arrived after every task that works.
export const firstComeFirstServed = (): boolean =>
  state.waiting.every((late) =>
    state.active.every((early) => arrivals.indexOf(early) < arrivals.indexOf(late)),
  );
