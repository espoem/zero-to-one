// Seeded-bug spec: the mutant stores a value without a valid lease, so a slow reader brings back the old value (exit 12).
// Bounds: one key, two readers, database values 0..2, at most one change at a time, at most 9 steps. Unmodeled: several keys, lost messages, and a writer that dies between the change and the removal.
// Implementation: technologies/valkey/examples/lib/04-leased-cache.ts (LeasedCache).
import { LeasedCacheBug as LeasedCache } from './mutants/04-leased-cache-no-check.ts';

type Reader = 0 | 1;

let cache = new LeasedCache<number>();
let database = 0;
let changeOpen = false;
let steps = 0;
let leases: number[] = [0, 0];
let values: number[] = [-1, -1];

export const look = (reader: Reader) => {
  if (steps >= 9 || leases[reader] !== 0) return;
  const found = cache.get('k');
  if (found.kind !== 'load') return;
  leases[reader] = found.lease;
  steps += 1;
};

export const readDatabase = (reader: Reader) => {
  if (steps >= 9 || leases[reader] === 0 || values[reader] !== -1) return;
  values[reader] = database;
  steps += 1;
};

export const store = (reader: Reader) => {
  if (steps >= 9 || values[reader] === -1) return;
  cache.store('k', leases[reader] as number, values[reader] as number);
  leases[reader] = 0;
  values[reader] = -1;
  steps += 1;
};

export const change = () => {
  if (steps >= 9 || changeOpen || database >= 2) return;
  database += 1;
  changeOpen = true;
  steps += 1;
};

export const removeAfterChange = () => {
  if (steps >= 9 || !changeOpen) return;
  cache.remove('k');
  changeOpen = false;
  steps += 1;
};

export const leaseRunsOut = () => {
  if (steps >= 9) return;
  cache.remove('k');
  steps += 1;
};

// Invariant: [Module 04 §3](../../../modules/04-caching.md#3-old-values-and-the-lease) — when no change waits for its removal, the cache holds the value of the database or none.
export const noOldValueStays = (): boolean => {
  const found = cache.peek('k');
  return changeOpen || found === undefined || found === database;
};
