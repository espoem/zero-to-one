import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { RobinHoodHashTable, rabinKarpSearch } from './lib/03-hashing-and-hash-tables.ts';

describe('Module 03: Hashing, Hash Tables & Rabin-Karp String Matching', () => {
  it('Robin Hood hash table correctly sets, retrieves, and backward-shift deletes keys', () => {
    const map = new RobinHoodHashTable<string, number>(8);

    map.set('apple', 100);
    map.set('banana', 200);
    map.set('cherry', 300);
    map.set('date', 400);

    assert.equal(map.get('apple'), 100);
    assert.equal(map.get('banana'), 200);
    assert.equal(map.get('cherry'), 300);
    assert.equal(map.get('date'), 400);
    assert.equal(map.get('elderberry'), undefined);

    // Overwrite existing key
    map.set('banana', 250);
    assert.equal(map.get('banana'), 250);

    // Deletion with backward shifting
    assert.equal(map.delete('banana'), true);
    assert.equal(map.has('banana'), false);
    assert.equal(map.get('banana'), undefined);

    // Verify remaining keys are still accessible after deletion
    assert.equal(map.get('apple'), 100);
    assert.equal(map.get('cherry'), 300);
    assert.equal(map.get('date'), 400);
  });

  it('proves Robin Hood hash table automatically resizes while preserving all entries', () => {
    const map = new RobinHoodHashTable<string, number>(4);
    const N = 500;

    for (let i = 0; i < N; i++) {
      map.set(`key_${i}`, i * 10);
    }

    assert.equal(map.size, N);
    assert.ok(map.capacity >= 512);

    for (let i = 0; i < N; i++) {
      assert.equal(map.get(`key_${i}`), i * 10);
    }
  });

  it('Rabin-Karp correctly finds all occurrences of substring patterns in O(n + m) time', () => {
    const text = 'AABAACAADAABAABA';
    const pattern = 'AABA';

    const matches = rabinKarpSearch(text, pattern);
    assert.deepEqual(matches, [0, 9, 12]);
  });

  it('property test: Rabin-Karp matches naive string search across arbitrary strings', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 50 }),
        fc.string({ minLength: 1, maxLength: 5 }),
        (text, pattern) => {
          const rkMatches = rabinKarpSearch(text, pattern);

          // Naive ground-truth search
          const expected: number[] = [];
          let idx = text.indexOf(pattern);
          while (idx !== -1) {
            expected.push(idx);
            idx = text.indexOf(pattern, idx + 1);
          }

          assert.deepEqual(rkMatches, expected);
        },
      ),
      { numRuns: 150 },
    );
  });
});
