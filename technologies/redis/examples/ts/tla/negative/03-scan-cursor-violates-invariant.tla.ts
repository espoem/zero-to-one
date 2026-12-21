// Seeded-bug spec: the mutant nextCursor skips buckets, so fullScanCoversEveryKey must fail (exit 12).
// Bounds: 4 original keys hashed into a 4-bucket table, at most 4 scan calls (a complete pass), no resizing. Unmodeled: table growth/shrink duplicates, rehash cursor masks, deletions during SCAN, and large key counts.
// Implementation: technologies/redis/examples/ts/lib/keyspace.ts (ScanTable).
import { ScanTable } from './mutants/03-scan-bug.ts';

let table = new ScanTable(4, ['k1', 'k2', 'k3', 'k4']);
let cursor = 0;
let seen: string[] = [];
let steps = 0;
let started = false;
let completed = false;

export const scanOnce = () => {
  if (steps >= 4 || completed) return;
  const r = table.scan(cursor);
  seen = [...seen, ...r.keys];
  cursor = r.cursor;
  started = true;
  if (cursor === 0) completed = true;
  steps += 1;
};

// Invariant: [Module 03 §5](../../../../modules/03-keys-expiry-eviction-and-memory.md#5-scan-vs-keys-and-the-reverse-binary-cursor) — a full SCAN traversal using the reverse-binary cursor visits every bucket and returns every stable key, with no key omitted during a complete pass.
export const fullScanCoversEveryKey = (): boolean => {
  if (!started) return true;
  if (!completed) return cursor >= 0 && cursor < 4;
  const unique = new Set(seen);
  for (const k of ['k1', 'k2', 'k3', 'k4']) if (!unique.has(k)) return false;
  return unique.size === seen.length;
};
