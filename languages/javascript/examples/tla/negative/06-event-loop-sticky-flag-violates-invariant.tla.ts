// Expected failure: exit 12 (violates checkpointDrainedBetweenRuns because mutant leaves performingCheckpoint true).
// Bounds: at most 3 enqueue actions plus 2 run() calls; each run() is capped at 6 loop steps;
// task sources limited to 'timer' (delay 0 or 1 ms) and 'message'; each task queues 0, 1, or a
// chain of 2 microtasks; at most one requestAnimationFrame callback per enqueue; frameMs = 2.
// Unmodeled: real timer clamping, throttled rendering opportunities, multiple documents, the
// ResizeObserver depth loop, and microtask starvation (chains are bounded, so the limit never trips).
// Implementation: languages/javascript/examples/lib/06-event-loop-model.js (EventLoopModel).
import { EventLoopModel } from './mutants/06-event-loop-sticky-flag.js';

let model = new EventLoopModel({ frameMs: 2 });
let enqueued = 0;
let runs = 0;
// Microtask queue length observed at the start of every task and rAF callback.
let pendingAtTaskStart: number[] = [];

const queueMicrotasks = (count: 0 | 1 | 2) => {
  if (count === 0) return;
  model.queueMicrotask(() => {
    if (count === 2) model.queueMicrotask(() => {});
  });
};

export const queueTimerTask = (delay: 0 | 1, microtasks: 0 | 1 | 2) => {
  if (enqueued >= 3) return;
  model.setTimeout(
    'timer',
    () => {
      pendingAtTaskStart = [...pendingAtTaskStart, model.microtasks.length];
      queueMicrotasks(microtasks);
    },
    delay,
  );
  enqueued += 1;
};

export const queueMessageTask = (microtasks: 0 | 1 | 2) => {
  if (enqueued >= 3) return;
  model.queueTask('message', 'message', () => {
    pendingAtTaskStart = [...pendingAtTaskStart, model.microtasks.length];
    queueMicrotasks(microtasks);
  });
  enqueued += 1;
};

export const requestFrame = (microtasks: 0 | 1 | 2) => {
  if (enqueued >= 3) return;
  model.requestAnimationFrame(() => {
    pendingAtTaskStart = [...pendingAtTaskStart, model.microtasks.length];
    queueMicrotasks(microtasks);
  });
  enqueued += 1;
};

export const runLoop = () => {
  if (runs >= 2) return;
  model.run({ maxSteps: 6 });
  runs += 1;
};

// Invariant: [Module 06 §4](../../../modules/06-agents-realms-job-queue.md#processing-model-8173-verified-against-the-html-standard-source-on-2026-10-30) — when the loop selects the next task, the microtask queue is empty.
export const microtaskQueueEmptyWhenTaskStarts = (): boolean =>
  pendingAtTaskStart.every((n) => n === 0);

// Invariant: [Module 06 §4](../../../modules/06-agents-realms-job-queue.md#processing-model-8173-verified-against-the-html-standard-source-on-2026-10-30) — every task is followed by a complete drain, and the re-entrancy flag is reset.
export const checkpointDrainedBetweenRuns = (): boolean =>
  model.performingCheckpoint === false && (runs === 0 || model.microtasks.length === 0);
