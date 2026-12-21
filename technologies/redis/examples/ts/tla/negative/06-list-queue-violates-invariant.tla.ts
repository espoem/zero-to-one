// Seeded-bug spec: the mutant lmove drops the moved item, so jobsConservedAcrossLists must fail (exit 12).
// Bounds: two jobs in the source queue, one atomic move to a processing list, at most 4 actions per run. Unmodeled: worker crashes, blocking BLMOVE timeouts, and multiple workers.
// Implementation: technologies/redis/examples/ts/lib/streams.ts (ListQueue).
import { ListQueue } from './mutants/06-listqueue-bug.ts';

let q = new ListQueue();
let pushed = 0;
let removed = 0;
let steps = 0;
let lostItem = false;

const observe = (): void => {
  if (q.len('jobs') + q.len('processing:1') + removed !== pushed) lostItem = true;
};

export const pushJob = () => {
  if (steps >= 4 || pushed >= 2) return;
  pushed += 1;
  q.lpush('jobs', `job-${pushed}`);
  observe();
  steps += 1;
};

export const moveToProcessing = () => {
  if (steps >= 4) return;
  if (q.lmove('jobs', 'processing:1') === null) return;
  observe();
  steps += 1;
};

export const finishJob = () => {
  if (steps >= 4) return;
  const v = q.lmove('processing:1', 'done');
  if (v === null) return;
  removed += 1;
  q.lrem('done', v);
  observe();
  steps += 1;
};

// Invariant: [Module 06 §3](../../../../modules/06-messaging-pubsub-streams-and-queues.md#3-lists-as-queues-and-the-reliable-queue-pattern) — an atomic LMOVE keeps each job in exactly one list (source, processing or done) until removed, never losing it between lists.
export const jobsConservedAcrossLists = (): boolean => !lostItem;
