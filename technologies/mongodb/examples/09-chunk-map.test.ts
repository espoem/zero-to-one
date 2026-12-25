import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { ChunkMap } from './lib/09-chunk-map.ts';

const map = new ChunkMap([
  { from: 0, shard: 0 },
  { from: 10, shard: 1 },
  { from: 20, shard: 0 },
  { from: 30, shard: 2 },
]);

test('a query with the shard key asks one shard, a range asks the shards of its chunks', () => {
  assert.equal(map.shardOf(10), 1);
  assert.deepEqual(map.shardsOf(12, 12), [1]);
  assert.deepEqual(map.shardsOf(5, 25), [0, 1]);
  assert.deepEqual(map.shardsOf(0, 99), [0, 1, 2]);
});

test('growing keys all go to the last chunk', () => {
  const shards = [100, 101, 102, 103].map((key) => map.shardOf(key));
  assert.deepEqual(shards, [2, 2, 2, 2]);
});

test('a chunk with one key cannot be divided', () => {
  const small = map.split(11).split(12);
  assert.equal(small.split(11), small);
});

test('a split changes no owner, a move changes the owner of one chunk', () => {
  const split = map.split(15);
  assert.equal(split.shardOf(15), 1);
  const moved = split.move(15, 2);
  assert.deepEqual(
    [14, 15, 19, 20].map((key) => moved.shardOf(key)),
    [1, 2, 2, 0],
  );
  assert.equal(moved.version, 3);
});

test('the search finds the same chunk as a look at all chunks', () => {
  const starts = fc.uniqueArray(fc.integer({ min: 1, max: 50 }));
  fc.assert(
    fc.property(starts, fc.nat({ max: 60 }), (from, key) => {
      const sorted = [0, ...from.toSorted((a, b) => a - b)];
      const chunks = new ChunkMap(sorted.map((start, shard) => ({ from: start, shard })));
      assert.equal(
        chunks.shardOf(key),
        sorted.findLastIndex((start) => start <= key),
      );
    }),
  );
});
