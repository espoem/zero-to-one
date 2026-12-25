// Seeded-bug spec: the mutant writes a new value into a snapshot that began earlier (exit 12).
// Bounds: two keys that exist at the start and one new key, values '1' (before) and '2' (during), one snapshot. Unmodeled: several databases, FLUSHDB, large keys that are saved in parts, and the file itself.
// Implementation: technologies/valkey/examples/lib/09-snapshot.ts (SnapshotStore).
import { SnapshotStoreBug as SnapshotStore } from './mutants/09-snapshot-late-value.ts';

type Key = 'a' | 'b' | 'c';

let store = new SnapshotStore();
store.set('a', '1');
store.set('b', '1');
let started = false;

export const start = () => {
  if (started) return;
  store.startSnapshot();
  started = true;
};

export const saveNext = () => {
  if (started) store.saveNext();
};

export const change = (key: Key) => {
  if (started) store.set(key, '2');
};

export const remove = (key: Key) => {
  if (started) store.delete(key);
};

// Invariant: [Module 09 §3](../../../modules/09-persistence-and-snapshots.md#3-how-a-snapshot-stays-consistent) — a finished snapshot is the state at its start.
export const snapshotIsOneMoment = (): boolean => {
  const saved = started ? store.snapshot : undefined;
  if (saved === undefined) return true;
  return saved.get('a') === '1' && saved.get('b') === '1' && !saved.has('c');
};
