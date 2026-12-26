// Seeded-bug spec: a compaction makes the file smaller (exit 12).
// Bounds: quota 8 bytes, the keys a and b, values of 5 or 1 bytes, compaction always at the latest revision, at most 6 actions.
// Unmodeled: real bbolt pages, the size of deletion markers, writes that pass the first quota check at the same time, several members, and transactions.
// Implementation: technologies/kubernetes/examples/ts/lib/kubernetes-model.ts (EtcdMvccEngine).
import { EtcdMvccEngine } from './mutants/etcd-compact-shrinks-file.ts';

type Key = 'a' | 'b';

let engine = new EtcdMvccEngine(8);
let stored: Partial<Record<Key, string>> = {};
let alarm = false;
let compactedAll = false;
let wrongSize = false;
let steps = 0;

const liveBytes = () => (stored.a?.length ?? 0) + (stored.b?.length ?? 0);

export const put = (key: Key, value: 'xxxxx' | 'yyyyy' | 'z') => {
  if (steps >= 6) return;
  steps += 1;
  try {
    engine.put(key, value);
    stored = { ...stored, [key]: value };
    compactedAll = false;
  } catch {
    alarm = true;
  }
};

export const remove = (key: Key) => {
  if (steps >= 6) return;
  steps += 1;
  engine.delete(key);
  stored = { ...stored, [key]: undefined };
  compactedAll = false;
};

export const compact = () => {
  if (steps >= 6) return;
  steps += 1;
  const before = engine.currentSizeBytes;
  try {
    engine.compact(engine.revision);
  } catch {
    // Nothing has changed since the last compaction.
  }
  compactedAll = true;
  if (engine.currentSizeBytes !== before) wrongSize = true;
};

export const defrag = () => {
  if (steps >= 6) return;
  steps += 1;
  engine.defrag();
  if (compactedAll && engine.currentSizeBytes !== liveBytes()) wrongSize = true;
};

export const disarm = () => {
  if (steps >= 6) return;
  steps += 1;
  engine.disarmAlarm();
  alarm = false;
};

// Invariant: [Module 02 §5.3](../../../../modules/02-control-plane-internals.md#53-compaction-defragmentation-and-db-quota)
// The database never reaches its quota, and reads return the last accepted write or deletion, also during the alarm.
export const quotaRejectsWritesAndKeepsReads = (): boolean =>
  engine.currentSizeBytes < engine.quotaBytes &&
  engine.get('a') === stored.a &&
  engine.get('b') === stored.b;

// Invariant: [Module 02 §5.3](../../../../modules/02-control-plane-internals.md#53-compaction-defragmentation-and-db-quota)
// A refused write raises the alarm, and only an explicit disarm ends it.
export const onlyDisarmEndsTheAlarm = (): boolean => engine.alarmNoSpace === alarm;

// Invariant: [Module 02 §5.3](../../../../modules/02-control-plane-internals.md#53-compaction-defragmentation-and-db-quota)
// A compaction keeps the size of the file. A defragmentation after it leaves only the current values.
export const onlyDefragShrinksTheFile = (): boolean => !wrongSize;
