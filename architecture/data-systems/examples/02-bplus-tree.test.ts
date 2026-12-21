import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { BPlusTree } from './lib/02-bplus-tree.ts';

export { BPlusTree };

describe('B+Tree Indexing Engine', () => {
  it('correctly inserts and retrieves point keys across internal node splits', () => {
    const tree = new BPlusTree<number, string>(3);
    const entries: [number, string][] = [
      [10, 'ten'],
      [20, 'twenty'],
      [5, 'five'],
      [15, 'fifteen'],
      [25, 'twenty-five'],
      [30, 'thirty'],
    ];

    for (const [k, v] of entries) {
      tree.insert(k, v);
    }

    for (const [k, v] of entries) {
      assert.equal(tree.get(k), v);
    }
    assert.equal(tree.get(999), null);
  });

  it('executes efficient sequential range scans via leaf sibling pointers', () => {
    const tree = new BPlusTree<number, number>(4);
    for (let i = 1; i <= 50; i++) {
      tree.insert(i, i * 10);
    }

    const range = tree.rangeScan(15, 25);
    assert.equal(range.length, 11);
    assert.equal(range[0]?.key, 15);
    assert.equal(range[0]?.value, 150);
    assert.equal(range[10]?.key, 25);
    assert.equal(range[10]?.value, 250);
  });

  it('property-based: arbitrary randomized insertions maintain sorted order and lookup consistency', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: -1000, max: 1000 }), { minLength: 10, maxLength: 100 }),
        (keys) => {
          const tree = new BPlusTree<number, number>(4);
          const map = new Map<number, number>();

          for (const k of keys) {
            tree.insert(k, k * 2);
            map.set(k, k * 2);
          }

          for (const [k, v] of map.entries()) {
            assert.equal(tree.get(k), v);
          }

          // Verify range scan across entire bounds matches sorted map entries
          const allRange = tree.rangeScan(-1000, 1000);
          const expectedSorted = Array.from(map.entries())
            .sort((a, b) => a[0] - b[0])
            .map(([key, value]) => ({ key, value }));

          assert.deepEqual(allRange, expectedSorted);
        },
      ),
    );
  });
});
