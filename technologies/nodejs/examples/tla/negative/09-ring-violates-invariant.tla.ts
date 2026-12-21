// Seeded-bug negative spec: imports a faithful mutant copy from negative/mutants/.
// Bounds: ring capacity 3, at most 4 pushes and 4 pops; values in {0, 1, 2}.
// Unmodeled: real worker threads, atomic wait/notify interleavings, SharedArrayBuffer
// memory-model details beyond the single-threaded FIFO contract.
// Implementation: technologies/nodejs/examples/lib/09-ring.ts (Ring, createRing).
import { Ring, createRing } from './mutants/09-ring-bug.ts';

let ring = new Ring(createRing(3));
let queue: number[] = [];
let mismatch = false;
let badReject = false;
let pushes = 0;
let pops = 0;

export const push = (value: 0 | 1 | 2) => {
  if (pushes >= 4) return;
  pushes += 1;
  const ok = ring.push(value);
  if (ok) {
    queue = [...queue, value];
  } else if (queue.length !== 3) {
    badReject = true;
  }
};

export const pop = () => {
  if (pops >= 4) return;
  pops += 1;
  const v = ring.pop();
  if (v === undefined) {
    if (queue.length > 0) mismatch = true;
    return;
  }
  const head = queue[0];
  if (head === undefined || head !== v) mismatch = true;
  queue = queue.slice(1);
};

// Invariant: [Module 09 §4.1](../../../modules/09-concurrency-and-scaling.md#41-a-lock-free-single-producer-single-consumer-ring-buffer) — 0 <= tail - head <= capacity, full rejection happens only at capacity, and every popped value is the FIFO head.
export const ringPreservesFifo = (): boolean =>
  !mismatch && !badReject && queue.length >= 0 && queue.length <= 3;
