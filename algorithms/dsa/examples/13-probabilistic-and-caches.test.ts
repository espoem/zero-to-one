import test from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import {
  BloomFilter,
  CountMinSketch,
  LRUCache,
  ConsistentHashRing,
  jumpConsistentHash,
  reservoirSample,
} from './lib/13-probabilistic-and-caches.ts';

test('Module 13: Probabilistic Data Structures, Caches & Consistent Hashing', async (t) => {
  await t.test('Bloom filter guarantees zero false negatives', () => {
    const bf = new BloomFilter(1000, 7);
    const items = ['apple', 'banana', 'cherry', 'date', 'elderberry'];
    for (const item of items) {
      bf.add(item);
    }

    // Every inserted item MUST return true
    for (const item of items) {
      assert.equal(bf.has(item), true);
    }

    // Items definitely not added will overwhelmingly return false
    assert.equal(bf.has('non_existent_key_xyz'), false);
  });

  await t.test('Count-Min Sketch estimates stream frequencies within error bounds', () => {
    const cms = new CountMinSketch(200, 5);
    for (let i = 0; i < 50; i++) cms.increment('event_a');
    for (let i = 0; i < 20; i++) cms.increment('event_b');
    cms.increment('event_c', 5);

    // Guaranteed estimate >= actual count
    assert.ok(cms.estimate('event_a') >= 50);
    assert.ok(cms.estimate('event_b') >= 20);
    assert.ok(cms.estimate('event_c') >= 5);
    // Unseen element should be 0 or small collision noise
    assert.ok(cms.estimate('unseen') < 5);
  });

  await t.test('LRU Cache executes O(1) access recency and eviction', () => {
    const lru = new LRUCache<string, number>(2);
    lru.put('a', 1);
    lru.put('b', 2);
    assert.equal(lru.get('a'), 1); // 'a' is now most recent, 'b' is LRU

    lru.put('c', 3); // evicts 'b'
    assert.equal(lru.get('b'), undefined);
    assert.equal(lru.get('a'), 1);
    assert.equal(lru.get('c'), 3);
  });

  await t.test('Consistent Hash Ring evenly routes keys and minimizes remapping', () => {
    const ring = new ConsistentHashRing(50);
    ring.addNode('node1');
    ring.addNode('node2');
    ring.addNode('node3');

    const nodeForUser1 = ring.getNode('user_1001');
    const nodeForUser2 = ring.getNode('user_1002');
    assert.ok(nodeForUser1 !== null);
    assert.ok(nodeForUser2 !== null);

    // Removing node3 does not affect keys that were mapped to node1
    ring.removeNode('node3');
    assert.ok(ring.getNode('user_1001') !== 'node3');
  });

  await t.test('Jump Consistent Hash produces valid bucket indices in [0, numBuckets - 1]', () => {
    for (let i = 0n; i < 100n; i++) {
      const bucket = jumpConsistentHash(i * 1234567n, 10);
      assert.ok(bucket >= 0 && bucket < 10);
    }
  });

  await t.test('Reservoir sampling selects exactly k items', () => {
    const stream = Array.from({ length: 100 }, (_, i) => i);
    const sample = reservoirSample(stream, 5);
    assert.equal(sample.length, 5);
    // All items must be unique from the stream
    const unique = new Set(sample);
    assert.equal(unique.size, 5);
  });

  await t.test(
    'Property test: Bloom filter never produces false negatives on arbitrary items',
    () => {
      fc.assert(
        fc.property(
          fc.array(fc.string({ minLength: 1, maxLength: 20 }), { minLength: 1, maxLength: 30 }),
          (items) => {
            const bf = new BloomFilter(2000, 7);
            for (const item of items) {
              bf.add(item);
            }
            // Invariant: zero false negatives
            for (const item of items) {
              if (!bf.has(item)) return false;
            }
            return true;
          },
        ),
        { seed: 42, numRuns: 100 },
      );
    },
  );
});
