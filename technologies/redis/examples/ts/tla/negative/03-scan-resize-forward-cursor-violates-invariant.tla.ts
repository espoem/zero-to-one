// Seeded-bug spec: a cursor that counts upwards misses keys when the table changes its size (exit 12).
// Bounds: 4 keys that stay for the whole pass and one that is added and removed, tables of 2, 4 and 8 buckets, at most 2 resizes and at most 12 calls of SCAN.
// Unmodeled: incremental rehashing (a resize is atomic here, while Redis visits both tables), COUNT, MATCH, and expired keys.
// Implementation: technologies/redis/examples/ts/lib/keyspace.ts (ScanTable).
import { ScanTable } from './mutants/03-scan-forward-cursor.ts';

const stable = ['k1', 'k2', 'k3', 'k4'];
let table = new ScanTable(4, stable);
let cursor = 0;
let seen: string[] = [];
let calls = 0;
let resizes = 0;
let hasExtra = false;
let completed = false;

export const scan = () => {
  if (completed || calls >= 12) return;
  calls += 1;
  const page = table.scan(cursor);
  for (const key of page.keys) if (!seen.includes(key)) seen.push(key);
  seen.sort();
  cursor = page.cursor;
  completed = cursor === 0;
};

export const resize = (size: 2 | 4 | 8) => {
  if (completed || resizes >= 2) return;
  resizes += 1;
  table.resize(size);
};

export const toggleExtraKey = () => {
  if (completed) return;
  if (hasExtra) table.remove('extra');
  else table.insert('extra');
  hasExtra = !hasExtra;
};

// Invariant: [Module 03 §5](../../../../modules/03-keys-expiry-eviction-and-memory.md#5-scan-vs-keys-and-the-reverse-binary-cursor)
// A complete pass returns each key that was in the table for the whole pass, also when the table changes its size.
export const completePassReturnsEachStableKey = (): boolean =>
  !completed || stable.every((key) => seen.includes(key));
