import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { ShardedCollection } from './lib/09-chunk-move.ts';

test('after a move the old shard still stores documents that it does not own', () => {
  const orders = new ShardedCollection(2);
  for (const key of [1, 2, 3]) orders.insert(key);
  orders.split(2);
  orders.startMove(2, 1);
  orders.finishMove();
  assert.deepEqual(orders.stored(0), [1, 2, 3]);
  assert.deepEqual(orders.stored(1), [2, 3]);
  assert.deepEqual(orders.find(0, 9), [1, 2, 3]);
  orders.removeOrphans();
  assert.deepEqual(orders.stored(0), [1]);
});

test('a write during the move is not lost', () => {
  const orders = new ShardedCollection(2);
  orders.startMove(0, 1);
  orders.insert(5);
  orders.finishMove();
  orders.removeOrphans();
  assert.deepEqual(orders.find(5, 5), [5]);
});

test('every document is found exactly once at any moment', () => {
  const key = fc.nat({ max: 9 });
  const step = fc.record({
    action: fc.constantFrom('insert', 'split', 'start', 'finish', 'clean'),
    key,
    to: fc.nat({ max: 2 }),
  });
  fc.assert(
    fc.property(fc.array(step, { maxLength: 40 }), (steps) => {
      const orders = new ShardedCollection(3);
      const inserted = new Set<number>();
      let moving = false;
      for (const { action, key: at, to } of steps) {
        if (action === 'insert') {
          orders.insert(at);
          inserted.add(at);
        }
        if (action === 'split' && !moving) orders.split(at);
        if (action === 'start') {
          orders.startMove(at, to);
          moving = true;
        }
        if (action === 'finish') {
          orders.finishMove();
          moving = false;
        }
        if (action === 'clean') orders.removeOrphans();
        assert.deepEqual(
          orders.find(0, 9),
          [...inserted].toSorted((a, b) => a - b),
        );
      }
    }),
  );
});
