// Seeded-bug spec: the mutant differs in that readers do not wait for a running load (exit 12).
// Bounds: one key, two readers, a database with at most two changes; each step of a reader can be late, and a load can fail. Unmodeled: the end of the lifetime of an entry, several processes with caches of their own.
// Implementation: technologies/nestjs/examples/lib/10-guarded-cache.ts (look, store, invalidate).
import {
  emptySlot,
  invalidate,
  look,
  store,
  type Slot,
} from './mutants/10-guarded-cache-many-loads.ts';

let slot: Slot = emptySlot;
let database = 0;
let mustInvalidate = false;
// The version with which each reader started its load; 0 means no load.
let firstVersion = 0;
let secondVersion = 0;
// The value that each reader has read; -1 means not yet.
let firstValue = -1;
let secondValue = -1;

export const change = () => {
  if (database === 2 || mustInvalidate) return;
  database += 1;
  mustInvalidate = true;
};

export const afterChange = () => {
  if (!mustInvalidate) return;
  slot = invalidate(slot);
  mustInvalidate = false;
};

export const lookUp = (who: 'first' | 'second') => {
  if ((who === 'first' ? firstVersion : secondVersion) !== 0) return;
  const next = look(slot);
  slot = next.slot;
  if (next.answer !== 'load') return;
  if (who === 'first') firstVersion = slot.version;
  else secondVersion = slot.version;
};

export const read = (who: 'first' | 'second') => {
  if (who === 'first' && firstVersion !== 0) firstValue = database;
  if (who === 'second' && secondVersion !== 0) secondValue = database;
};

export const finish = (who: 'first' | 'second', failed: boolean) => {
  const version = who === 'first' ? firstVersion : secondVersion;
  const value = who === 'first' ? firstValue : secondValue;
  if (version === 0 || (value === -1 && !failed)) return;
  slot = store(slot, version, failed ? undefined : value);
  if (who === 'first') {
    firstVersion = 0;
    firstValue = -1;
  } else {
    secondVersion = 0;
    secondValue = -1;
  }
};

// Invariant: [Module 10 §4](../../../modules/10-queues-caching-and-resilience.md#4-caching) — after the invalidation, the cache is empty or up to date.
export const noOldValue = (): boolean =>
  mustInvalidate || slot.value === undefined || slot.value === database;

// Invariant: [Module 10 §4](../../../modules/10-queues-caching-and-resilience.md#4-caching) — for one version, only one reader loads.
export const oneLoad = (): boolean => firstVersion === 0 || firstVersion !== secondVersion;
