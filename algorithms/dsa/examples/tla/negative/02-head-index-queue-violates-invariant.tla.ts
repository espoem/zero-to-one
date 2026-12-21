// Seeded-bug spec: dequeue reads the slot after head instead of the head slot, skipping the FIFO front; queueMatchesFifo must be violated (exit 12).
// Bounds: values in {"a", "b"}, enqueue and dequeue operations, at most 4 operations, live queue length <= 4.
// Unmodeled: compaction triggered only after head >= 32 and half-full (covered by the node:test fast-check suite), undefined-slot reference release.
// Implementation: algorithms/dsa/examples/lib/02b-queues-and-min-stack.ts (HeadIndexQueue).
import { HeadIndexQueue } from './mutants/head-index-queue-off-by-one-bug.ts';

let queue = new HeadIndexQueue<string>();
let model: string[] = [];
let diverged = false;
let dequeues = 0;
let steps = 0;

export const enqueue = (item: 'a' | 'b') => {
  if (steps >= 4) return;
  queue.enqueue(item);
  model = [...model, item];
  steps += 1;
};

export const dequeue = () => {
  if (steps >= 4) return;
  const got = queue.dequeue();
  if (got !== model[0]) diverged = true;
  model = model.slice(1);
  dequeues += 1;
  steps += 1;
};

// Invariant: [Module 02 §7](../../../modules/02-linear-structures-and-memory-layout.md#7-shift-revisited-specification-v8-reality-and-a-safe-queue) — the head index names the oldest live element, so every dequeue returns the FIFO front, length matches the model, and compaction moves at most one element per dequeue.
export const queueMatchesFifo = (): boolean =>
  !diverged && queue.length === model.length && queue.moved <= dequeues;
