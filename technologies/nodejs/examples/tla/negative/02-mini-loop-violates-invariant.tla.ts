// Seeded-bug negative spec: imports a faithful mutant copy from negative/mutants/.
// Bounds: at most 3 ticks, 3 microtasks and 3 timers scheduled; delay in {0, 1};
// at most 1 runLoop action. Unmodeled: I/O completions, close callbacks, nested scheduling
// from callbacks, real clock drift, and timer ordering based on wall clock.
// Implementation: technologies/nodejs/examples/lib/02-mini-loop.ts (MiniLoop).
import { MiniLoop } from './mutants/02-mini-loop-bug.ts';

let loop = new MiniLoop();
let ticks = 0;
let micros = 0;
let timers = 0;
let runs = 0;

export const scheduleTick = () => {
  if (ticks >= 3 || runs > 0) return;
  ticks += 1;
  loop.nextTick(() => {
    loop.log.push('tick');
  });
};

export const scheduleMicrotask = () => {
  if (micros >= 3 || runs > 0) return;
  micros += 1;
  loop.queueMicrotask(() => {
    loop.log.push('micro');
  });
};

export const scheduleTimer = (delay: 0 | 1) => {
  if (timers >= 3 || runs > 0) return;
  timers += 1;
  loop.setTimeout(() => {
    loop.log.push('timer');
  }, delay);
};

export const runLoop = () => {
  if (runs >= 1) return;
  runs += 1;
  loop.runMain(() => {});
};

// Invariant: [Module 02 §2](../../../modules/02-event-loop.md#2-one-iteration-of-uv_run) — after the loop has run, every queued tick, microtask and timer callback has run exactly once.
export const queuedCallbacksRunExactlyOnce = (): boolean => {
  if (runs === 0) return true;
  const count = (token: string): number => loop.log.filter((entry) => entry === token).length;
  return count('tick') === ticks && count('micro') === micros && count('timer') === timers;
};
