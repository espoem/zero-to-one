// Seeded-bug spec: a claim gives a worker an entry that a trim has deleted (exit 12).
// Bounds: at most 3 entries, one group with two consumers, one entry for each read or claim, a trim to 1 or 2 entries at any time.
// Unmodeled: idle times (a claim is possible at any moment), delivery limits, several groups (see 06-stream), and approximate trimming.
// Implementation: technologies/valkey/examples/lib/06-stream.ts (Stream).
import { Stream } from './mutants/06-stream-claims-deleted.ts';

let stream = new Stream();
stream.createGroup('mail');
let added = 0;
let claims = 0;
let deliveredDeletedEntry = false;
let trimmedNewest = false;

export const add = () => {
  if (added >= 3) return;
  added = stream.add('job');
};

export const read = (worker: 0 | 1) => {
  stream.readNew('mail', `w${worker}`, 0, 1);
};

export const claim = (worker: 0 | 1) => {
  if (claims >= 2) return;
  claims += 1;
  const taken = stream.claim('mail', `w${worker}`, 0, 0, 1);
  if (taken.some(({ id }) => !stream.has(id))) deliveredDeletedEntry = true;
};

export const acknowledge = (id: 1 | 2 | 3) => {
  stream.acknowledge('mail', id);
};

export const trim = (length: 1 | 2) => {
  stream.trim(length);
  if (added > 0 && !stream.has(added)) trimmedNewest = true;
};

// Invariant: [Module 06 §4](../../../modules/06-pubsub-streams-and-queues.md#4-consumer-groups) — a claim never gives a worker an entry that a trim has deleted.
export const claimGivesOnlyExistingEntries = (): boolean => !deliveredDeletedEntry;

// Invariant: [Module 06 §5](../../../modules/06-pubsub-streams-and-queues.md#5-keep-the-stream-short) — a trim deletes the oldest entries and keeps the newest one.
export const trimKeepsTheNewestEntry = (): boolean => !trimmedNewest;
