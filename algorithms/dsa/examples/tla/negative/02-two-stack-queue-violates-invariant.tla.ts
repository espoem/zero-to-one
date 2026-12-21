// Seeded-bug spec: the transfer drains the inbox from the bottom, so the outbox is not reversed and dequeue returns the newest item, so dequeueIsFifo must be violated (exit 12).
// Bounds: values in {"a", "b"}, operations enqueue and dequeue, at most 4 operations, queue length <= 4.
// Unmodeled: the amortized transfer count over long sequences (covered by the node:test suite).
// Implementation: algorithms/dsa/examples/lib/02b-queues-and-min-stack.ts (TwoStackQueue).
import { TwoStackQueue } from './mutants/two-stack-queue-transfer-bug.ts';

let queue = new TwoStackQueue<string>();
let model: string[] = [];
let diverged = false;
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
  steps += 1;
};

// Invariant: [Module 02 §8.1](../../../modules/02-linear-structures-and-memory-layout.md#81-a-fifo-queue-from-two-lifo-stacks-clrs-exercise-101-6) — the outbox is refilled only when empty, so outbox-top-first then
// inbox-bottom-first is the FIFO order and every dequeue returns the oldest live element.
export const dequeueIsFifo = (): boolean => !diverged;
