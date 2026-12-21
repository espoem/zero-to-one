import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { SlottedPage } from './lib/01-slotted-page.ts';

export { SlottedPage };

describe('Slotted Page Storage Architecture', () => {
  it('correctly inserts and retrieves variable-length tuples', () => {
    const page = new SlottedPage();
    assert.equal(page.itemCount, 0);
    assert.equal(page.freeSpace, 8192 - 16);

    const tuple1 = new TextEncoder().encode('Alice in Wonderland');
    const tuple2 = new TextEncoder().encode('Distributed Data Systems');
    const tuple3 = new TextEncoder().encode('Database Internals');

    const slot0 = page.insert(tuple1);
    const slot1 = page.insert(tuple2);
    const slot2 = page.insert(tuple3);

    assert.equal(slot0, 0);
    assert.equal(slot1, 1);
    assert.equal(slot2, 2);
    assert.equal(page.itemCount, 3);

    assert.deepEqual(page.get(0), tuple1);
    assert.deepEqual(page.get(1), tuple2);
    assert.deepEqual(page.get(2), tuple3);
  });

  it('preserves slot index indirection and consolidates free space upon compaction', () => {
    const page = new SlottedPage();
    const t0 = new Uint8Array(100).fill(1);
    const t1 = new Uint8Array(200).fill(2);
    const t2 = new Uint8Array(300).fill(3);

    page.insert(t0);
    page.insert(t1);
    page.insert(t2);

    const freeBeforeDelete = page.freeSpace;
    assert.equal(page.delete(1), true); // Delete middle tuple
    assert.equal(page.get(1), null);

    // Free space remains unchanged until compaction
    assert.equal(page.freeSpace, freeBeforeDelete);

    page.compact();

    // Free space increased by exactly the 200 bytes of deleted tuple t1
    assert.equal(page.freeSpace, freeBeforeDelete + 200);

    // Slot 0 and Slot 2 remain accessible with identical indices
    assert.deepEqual(page.get(0), t0);
    assert.deepEqual(page.get(2), t2);
  });

  it('property-based: arbitrary insertions and deletions maintain integrity under compaction', () => {
    fc.assert(
      fc.property(
        fc.array(fc.uint8Array({ minLength: 10, maxLength: 200 }), { minLength: 5, maxLength: 20 }),
        (items) => {
          const page = new SlottedPage();
          const inserted: { slot: number; data: Uint8Array }[] = [];

          for (const item of items) {
            const slot = page.insert(item);
            if (slot !== null) {
              inserted.push({ slot, data: item });
            }
          }

          // Randomly delete half the items
          for (let i = 0; i < inserted.length; i += 2) {
            page.delete(inserted[i]!.slot);
          }

          page.compact();

          // Verify surviving items are exact
          for (let i = 1; i < inserted.length; i += 2) {
            const retrieved = page.get(inserted[i]!.slot);
            assert.deepEqual(retrieved, inserted[i]!.data);
          }
        },
      ),
    );
  });
});
