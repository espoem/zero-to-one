// Seeded-bug spec: the mutant Connection ignores WATCH conflicts, so watchConflictAbortsQueuedWrites must fail (exit 12).
// Bounds: one key 'k', one watched transaction, values in {v1, intruder}, at most 5 actions per run. Unmodeled: multi-key WATCH, expiry-triggered touches, DISCARD, nested MULTI, and network queuing.
// Implementation: technologies/redis/examples/ts/lib/multi.ts (VersionedRedis, Connection).
import { VersionedRedis, Connection } from './mutants/05-multi-bug.ts';

let db = new VersionedRedis();
let conn = new Connection(db);
let watched = false;
let inTx = false;
let queued = false;
let otherTouched = false;
let conflictBreach = false;
let steps = 0;

export const watchK = () => {
  if (steps >= 5 || watched) return;
  conn.call('WATCH', 'k');
  watched = true;
  steps += 1;
};

export const beginMulti = () => {
  if (steps >= 5 || !watched || inTx) return;
  conn.call('MULTI');
  inTx = true;
  steps += 1;
};

export const queueSetV1 = () => {
  if (steps >= 5 || !inTx || queued) return;
  conn.call('SET', 'k', 'v1');
  queued = true;
  steps += 1;
};

export const otherClientWrite = () => {
  if (steps >= 5 || !watched || otherTouched) return;
  db.exec(['SET', 'k', 'intruder']);
  otherTouched = true;
  steps += 1;
};

export const execTx = () => {
  if (steps >= 5 || !inTx) return;
  const result = conn.call('EXEC');
  inTx = false;
  if (watched && otherTouched) {
    if (result !== null) conflictBreach = true;
    if ((db.data.get('k') ?? null) === 'v1') conflictBreach = true;
  }
  steps += 1;
};

// Invariant: [Module 05 §2](../../../../modules/05-transactions-scripting-and-functions.md#2-watch-optimistic-concurrency-check-and-set) — when a watched key is modified between WATCH and EXEC, EXEC returns nil and applies none of the queued commands.
export const watchConflictAbortsQueuedWrites = (): boolean => !conflictBreach;
