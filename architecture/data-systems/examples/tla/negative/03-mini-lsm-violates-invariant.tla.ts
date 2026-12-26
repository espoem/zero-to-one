// Seeded-bug negative spec: compacting SSTables newest-to-oldest lets stale entries overwrite newer ones (expected exit 12).
// Bounds: memtableThreshold = 2, keys in {'a', 'b'}, values in {'x', 'y'}, at most 5 operations (put, delete, flush, compact). Unmodeled: WAL crash replay, leveled SSTable size tiers, concurrent flushes, and Bloom false-positive rate sizing.
// Implementation: architecture/data-systems/examples/lib/mini-lsm.ts (MiniLSM).
import { MiniLSM } from './mutants/mini-lsm.ts';

let lsm = new MiniLSM(2);
let model = new Map<string, string | null>();
let steps = 0;

export const putKey = (k: 'a' | 'b', v: 'x' | 'y') => {
  if (steps >= 5) return;
  lsm.put(k, v);
  model.set(k, v);
  steps += 1;
};

export const deleteKey = (k: 'a' | 'b') => {
  if (steps >= 5) return;
  lsm.delete(k);
  model.set(k, null);
  steps += 1;
};

export const flush = () => {
  if (steps >= 5) return;
  lsm.flush();
  steps += 1;
};

export const compact = () => {
  if (steps >= 5) return;
  lsm.compact();
  steps += 1;
};

// Invariant: [Module 02 §3](../../../modules/02-storage-engines-b-trees-and-lsm.md#3-append-only-storage-engines-log-structured-merge-trees-lsm) — point lookups match the reference model map across memtable flushes, tombstones, and compactions.
export const lsmMatchesModel = (): boolean => {
  for (const k of ['a', 'b']) {
    const expected = model.get(k) ?? null;
    if (lsm.get(k) !== expected) return false;
  }
  return true;
};
