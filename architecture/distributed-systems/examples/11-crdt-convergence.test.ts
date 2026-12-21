import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { GCounter, ORSet } from './lib/11-crdts.ts';

export { GCounter, ORSet };

describe('Module 11: CRDT Convergence & Strong Eventual Consistency', () => {
  test('G-Counter merges deterministically regardless of message delivery order', () => {
    const n1 = new GCounter('node1');
    const n2 = new GCounter('node2');

    n1.inc(5);
    n2.inc(3);

    // Merge n1 into n2 and n2 into n1
    const m1 = GCounter.merge(n1, n2);
    const m2 = GCounter.merge(n2, n1);

    // Commutativity: merge(a, b) === merge(b, a)
    assert.equal(m1.value(), 8);
    assert.equal(m2.value(), 8);

    // Idempotence: merge(m, m) === m
    const mIdempotent = GCounter.merge(m1, m1);
    assert.equal(mIdempotent.value(), 8);
  });

  test('OR-Set guarantees Add-Wins semantics during concurrent add/remove', () => {
    const s1 = new ORSet<string>();
    const s2 = new ORSet<string>();

    // Initial state: Item 'apple' added with tag 't1' on s1
    s1.add('apple', 'tag_1');
    s2.merge(s1);
    assert.equal(s2.has('apple'), true);

    // Concurrently:
    // Replica 1 removes 'apple' (observes and marks 'tag_1' as tombstone)
    s1.remove('apple');
    // Replica 2 adds 'apple' again with new tag 'tag_2'
    s2.add('apple', 'tag_2');

    // Merge both replicas
    s1.merge(s2);
    s2.merge(s1);

    // Add wins! 'tag_2' was not observed by s1's remove, so 'apple' is preserved
    assert.equal(s1.has('apple'), true);
    assert.equal(s2.has('apple'), true);
  });

  test('Property test: G-Counter merge is commutative and associative', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 100 }),
        fc.integer({ min: 0, max: 100 }),
        fc.integer({ min: 0, max: 100 }),
        (v1, v2, v3) => {
          const a = new GCounter('A');
          const b = new GCounter('B');
          const c = new GCounter('C');

          a.inc(v1);
          b.inc(v2);
          c.inc(v3);

          // Commutativity
          const ab = GCounter.merge(a, b);
          const ba = GCounter.merge(b, a);
          assert.equal(ab.value(), ba.value());

          // Associativity: (A join B) join C === A join (B join C)
          const ab_c = GCounter.merge(ab, c);
          const bc = GCounter.merge(b, c);
          const a_bc = GCounter.merge(a, bc);
          assert.equal(ab_c.value(), a_bc.value());
          return true;
        },
      ),
      { seed: 42, numRuns: 100 },
    );
  });
});
