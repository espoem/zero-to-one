// Seeded-bug spec: the mutant producer table never expires ids, so a post-window retry is wrongly deduplicated and idempotencyWindowHonored must fail (exit 12).
// Bounds: one producer, one message id, dedup window 100000 ms, at most 4 actions per run. Unmodeled: multiple producers/ids, maxSize eviction, stream trimming, and actual Redis 8.6 IDMP storage.
// Implementation: technologies/redis/examples/ts/lib/streams.ts (Stream, IdempotentProducerTable).
import { Stream } from '../../lib/streams.ts';
import { IdempotentProducerTable } from './mutants/06-idempotent-bug.ts';

let stream = new Stream();
let table = new IdempotentProducerTable(100000, 100);
let steps = 0;
let added = false;
let retriedWithin = false;
let advanced = false;
let lateRetried = false;
let badWithinWindow = false;
let lateRecreated = false;

export const addOrder = () => {
  if (steps >= 4 || added) return;
  table.add(stream, 'orders-api', 'order-42', { total: '10' });
  added = true;
  steps += 1;
};

export const retryWithinWindow = () => {
  if (steps >= 4 || !added || retriedWithin || advanced) return;
  const before = stream.entries.length;
  const r = table.add(stream, 'orders-api', 'order-42', { total: '10' });
  if (!r.duplicate || stream.entries.length !== before) badWithinWindow = true;
  retriedWithin = true;
  steps += 1;
};

export const advanceBeyondWindow = () => {
  if (steps >= 4 || !added || advanced) return;
  stream.now += 100001;
  advanced = true;
  steps += 1;
};

export const retryAfterWindow = () => {
  if (steps >= 4 || !advanced || lateRetried) return;
  const before = stream.entries.length;
  const r = table.add(stream, 'orders-api', 'order-42', { total: '10' });
  lateRecreated = !r.duplicate && stream.entries.length === before + 1;
  lateRetried = true;
  steps += 1;
};

// Invariant: [Module 06 §2](../../../../modules/06-messaging-pubsub-streams-and-queues.md#2-streams) — idempotent production suppresses a duplicate XADD within the deduplication window, while a retry after the window expires is appended as a new entry.
export const idempotencyWindowHonored = (): boolean =>
  !badWithinWindow && (!lateRetried || lateRecreated);
