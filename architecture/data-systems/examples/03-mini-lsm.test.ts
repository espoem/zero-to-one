import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { MiniLSM } from './lib/03-mini-lsm.ts';

export { MiniLSM };

describe('Log-Structured Merge-Tree (LSM)', () => {
  it('correctly handles memtable flush, tombstones, and point lookups', () => {
    const lsm = new MiniLSM(3);

    lsm.put('k1', 'v1');
    lsm.put('k2', 'v2');
    lsm.put('k3', 'v3'); // Triggers flush to SSTable 1

    assert.equal(lsm.memtable.size, 0);
    assert.equal(lsm.sstables.length, 1);
    assert.equal(lsm.get('k1'), 'v1');
    assert.equal(lsm.get('k2'), 'v2');
    assert.equal(lsm.get('k3'), 'v3');

    // Update k1 and delete k2
    lsm.put('k1', 'v1_updated');
    lsm.delete('k2');
    lsm.put('k4', 'v4'); // Triggers flush to SSTable 2

    assert.equal(lsm.sstables.length, 2);
    assert.equal(lsm.get('k1'), 'v1_updated');
    assert.equal(lsm.get('k2'), null); // Correctly resolved to null via tombstone
    assert.equal(lsm.get('k4'), 'v4');
  });

  it('purges dead tombstones and merges files during compaction', () => {
    const lsm = new MiniLSM(2);
    lsm.put('a', 'apple');
    lsm.put('b', 'banana'); // SSTable 1

    lsm.delete('b');
    lsm.put('c', 'cherry'); // SSTable 2

    assert.equal(lsm.sstables.length, 2);
    assert.equal(lsm.get('b'), null);

    lsm.compact();

    assert.equal(lsm.sstables.length, 1);
    const compacted = lsm.sstables[0]!.entries;
    // 'b' tombstone purged, only active keys 'a' and 'c' remain
    assert.deepEqual(compacted, [
      { key: 'a', value: 'apple' },
      { key: 'c', value: 'cherry' },
    ]);
  });

  it('property-based: arbitrary series of puts and deletes match reference Map', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            op: fc.constantFrom('put', 'delete'),
            key: fc.stringMatching(/^[a-z]{1,3}$/),
            val: fc.stringMatching(/^[A-Z]{1,5}$/),
          }),
          { minLength: 10, maxLength: 60 },
        ),
        (operations) => {
          const lsm = new MiniLSM(4);
          const model = new Map<string, string>();

          for (const op of operations) {
            if (op.op === 'put') {
              lsm.put(op.key, op.val);
              model.set(op.key, op.val);
            } else {
              lsm.delete(op.key);
              model.delete(op.key);
            }
          }

          // Force flush and compaction
          lsm.flush();
          lsm.compact();

          // Assert all model keys match
          for (const [k, v] of model.entries()) {
            assert.equal(lsm.get(k), v);
          }
        },
      ),
    );
  });
});
