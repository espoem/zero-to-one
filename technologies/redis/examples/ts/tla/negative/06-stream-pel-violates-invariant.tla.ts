// Seeded-bug spec: the mutant XACK leaves acknowledged entries in the PEL, so pelDeliveryAndAckInvariant must fail (exit 12).
// Bounds: two stream entries, one consumer group, at most one read per entry, at most 5 actions per run. Unmodeled: XAUTOCLAIM idle transfers, MAXLEN trimming, multiple groups, and delivery counters.
// Implementation: technologies/redis/examples/ts/lib/streams.ts (Stream).
import { Stream, fmt } from './mutants/06-stream-bug.ts';

let s = new Stream();
let addedFirst = false;
let addedSecond = false;
let groupCreated = false;
let delivered: string[] = [];
let acked: string[] = [];
let duplicateDelivery = false;
let ackedStillPending = false;
let steps = 0;

export const addFirst = () => {
  if (steps >= 5 || addedFirst) return;
  s.xadd({ n: '1' });
  addedFirst = true;
  steps += 1;
};

export const addSecond = () => {
  if (steps >= 5 || !addedFirst || addedSecond) return;
  s.xadd({ n: '2' });
  addedSecond = true;
  steps += 1;
};

export const createGroup = () => {
  if (steps >= 5 || !addedSecond || groupCreated) return;
  s.xgroupCreate('g', '0');
  groupCreated = true;
  steps += 1;
};

export const readNext = () => {
  if (steps >= 5 || !groupCreated || delivered.length >= 2) return;
  const out = s.readNew('g', 'consumer-1', 1);
  for (const e of out) {
    const id = fmt(e.id);
    if (delivered.includes(id)) duplicateDelivery = true;
    delivered = [...delivered, id];
  }
  steps += 1;
};

export const ackFirst = () => {
  if (steps >= 5 || delivered.length === 0 || acked.length > 0) return;
  const id = delivered[0]!;
  s.xack('g', id);
  acked = [...acked, id];
  if (s.pending('g', id) !== undefined) ackedStillPending = true;
  steps += 1;
};

// Invariant: [Module 06 §2](../../../../modules/06-messaging-pubsub-streams-and-queues.md#2-streams) — a consumer group delivers each entry to at most one consumer per read and XACK removes acknowledged entries from the pending entries list.
export const pelDeliveryAndAckInvariant = (): boolean => !duplicateDelivery && !ackedStillPending;
