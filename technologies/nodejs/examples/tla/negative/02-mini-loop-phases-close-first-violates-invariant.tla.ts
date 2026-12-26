// Seeded-bug spec: the close callbacks run before the immediates (exit 12).
// Bounds: at most two I/O callbacks that complete in the same poll phase, each of which may schedule a timer of 1 ms, a close callback and an immediate, in this order.
// Unmodeled: a callback that takes longer than the timer, new I/O from the later phases, and the order when the main script schedules a timer and an immediate.
// Implementation: technologies/nodejs/examples/lib/02-mini-loop.ts (MiniLoop).
import { MiniLoop } from './mutants/02-mini-loop-close-first.ts';

let loop = new MiniLoop();
let callbacks = 0;
let scheduled = 0;
let ran = false;

export const completeIo = (timer: boolean, immediate: boolean, close: boolean) => {
  if (ran || callbacks >= 2) return;
  callbacks += 1;
  scheduled += Number(timer) + Number(immediate) + Number(close);
  loop.completeIo(() => {
    if (timer) loop.setTimeout(() => void loop.log.push('3 timer'), 1);
    if (close) loop.onClose(() => void loop.log.push('2 close'));
    if (immediate) loop.setImmediate(() => void loop.log.push('1 immediate'));
  });
};

export const runLoop = () => {
  if (ran) return;
  ran = true;
  loop.runMain(() => {});
};

// Invariant: [Module 02 §2](../../../modules/02-event-loop.md#2-one-iteration-of-uv_run)
// After the poll phase come the immediates, then the close callbacks, and then the timers of the next iteration. Each callback runs once.
export const phasesRunInOrder = (): boolean =>
  !ran || (loop.log.length === scheduled && loop.log.join() === [...loop.log].sort().join());
