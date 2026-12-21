import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { StreamTableEngine, type StreamEvent } from './lib/11-stream-table-duality.ts';

export { StreamTableEngine, type StreamEvent };

describe('Stream-Table Duality & Log Compaction', () => {
  it('correctly folds mutation stream into a consistent state table', () => {
    const engine = new StreamTableEngine();

    engine.append('user:1', 'Alice v1');
    engine.append('user:2', 'Bob v1');
    engine.append('user:1', 'Alice v2'); // Update
    engine.append('user:3', 'Charlie v1');
    engine.append('user:2', null); // Delete tombstone

    const table = engine.materializeTable();

    assert.equal(table.size, 2);
    assert.equal(table.get('user:1'), 'Alice v2');
    assert.equal(table.has('user:2'), false); // Deleted
    assert.equal(table.get('user:3'), 'Charlie v1');
  });

  it('proves that state table rebuilt from compacted log is identical to full raw log', () => {
    const engine = new StreamTableEngine();

    // 10 mutations across 3 keys
    engine.append('k1', 'val1_a');
    engine.append('k2', 'val2_a');
    engine.append('k3', 'val3_a');
    engine.append('k1', 'val1_b');
    engine.append('k2', 'val2_b');
    engine.append('k1', 'val1_c');
    engine.append('k3', null); // k3 deleted
    engine.append('k1', 'val1_d');
    engine.append('k4', 'val4_a');
    engine.append('k2', 'val2_c');

    const rawTable = engine.materializeTable();

    // Perform log compaction
    const compactedLog = engine.compactLog();

    // Compacted log size must be much smaller than 10 events
    assert.equal(compactedLog.length, 3); // Only k1, k2, k4 remain

    // Reconstruct table from compacted log
    const tableFromCompacted = new Map<string, string>();
    for (const ev of compactedLog) {
      tableFromCompacted.set(ev.key, ev.value!);
    }

    // Proof of Duality: state table reconstructed from compacted log matches table from raw stream!
    assert.deepEqual(Object.fromEntries(rawTable), Object.fromEntries(tableFromCompacted));
  });
});
