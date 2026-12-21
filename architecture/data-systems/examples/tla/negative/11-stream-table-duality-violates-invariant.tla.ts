// Seeded-bug negative spec: retaining the earliest offset per key instead of latest breaks stream-table duality (expected exit 12).
// Bounds: 2 keys ('a', 'b'), values in {'v1', 'v2', null}, at most 4 appends. Unmodeled: broker segment rolling, tombstone delete.retention.ms grace windows for lagging consumers, and multi-partition ordering.
// Implementation: architecture/data-systems/examples/lib/11-stream-table-duality.ts (StreamTableEngine).
import { StreamTableEngine } from './mutants/11-stream-table-duality.ts';

let engine = new StreamTableEngine();
let steps = 0;

export const appendEvent = (key: 'a' | 'b', val: 'v1' | 'v2' | null) => {
  if (steps >= 4) return;
  engine.append(key, val, steps);
  steps += 1;
};

// Invariant: [Module 11 §3](../../../modules/11-stream-processing-and-event-logs.md#3-the-stream-table-duality-and-log-compaction) — materializing the state table from the compacted log yields the exact same live key-value entries as folding the full raw log.
export const compactedMatchesRawTable = (): boolean => {
  const raw = engine.materializeTable();
  const compacted = engine.compactLog();
  if (compacted.length !== raw.size) return false;
  for (const ev of compacted) {
    if (ev.value === null) return false;
    if (raw.get(ev.key) !== ev.value) return false;
  }
  return true;
};
