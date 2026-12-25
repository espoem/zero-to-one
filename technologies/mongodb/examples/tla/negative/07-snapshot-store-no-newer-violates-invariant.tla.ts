// Seeded-bug spec: the mutant differs in that write() ignores versions that were committed after the start (exit 12).
// Bounds: one counter, two transactions that add 1, one reader, at most three commits; begin, write, commit and abort in any order. Unmodeled: several keys, retries by the driver, the lifetime limit.
// Implementation: technologies/mongodb/examples/lib/07-snapshot-store.ts (SnapshotStore).
import { SnapshotStoreBug as SnapshotStore } from './mutants/07-snapshot-store-no-newer.ts';

type Id = 'a' | 'b';

let store = new SnapshotStore();
let commits = 0;
let added = { a: false, b: false };
let seen = -1;
let stable = true;

export const begin = (id: Id) => {
  if (store.isOpen(id) || commits === 2) return;
  store.begin(id);
  added[id] = false;
};

export const add = (id: Id) => {
  if (!store.isOpen(id) || added[id]) return;
  try {
    store.write(id, 'n', (store.read(id, 'n') ?? 0) + 1);
    added[id] = true;
  } catch {
    return; // the transaction is gone, and the client starts again
  }
};

export const commit = (id: Id) => {
  if (!store.isOpen(id) || !added[id]) return;
  store.commit(id);
  commits += 1;
};

export const abort = (id: Id) => {
  store.abort(id);
};

export const readerReads = () => {
  if (!store.isOpen('reader')) {
    store.begin('reader');
    seen = store.read('reader', 'n') ?? 0;
    return;
  }
  stable = stable && (store.read('reader', 'n') ?? 0) === seen;
};

// Invariant: [Module 07 §3](../../../modules/07-transactions-and-guarantees.md#3-two-transactions-at-once) — no addition is lost: the value is the number of commits.
export const noLostUpdate = (): boolean => (store.committed('n') ?? 0) === commits;

// Invariant: [Module 07 §3](../../../modules/07-transactions-and-guarantees.md#3-two-transactions-at-once) — a transaction that reads twice gets the same value.
export const readsAreStable = (): boolean => stable;
