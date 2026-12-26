// Seeded-bug spec: the mutant differs in that a shard also returns documents that it does not own (exit 12).
// Bounds: two shards, two chunks at the start, keys 0..3, at most three inserts, two moves and two splits; the cleanup runs at any time. Unmodeled: several routers, failures during the move, documents that change their key.
// Implementation: technologies/mongodb/examples/lib/09-chunk-move.ts (ShardedCollection).
import { ChunkMap } from '../../lib/09-chunk-map.ts';
import { ShardedCollectionBug as ShardedCollection } from './mutants/09-chunk-move-orphans.ts';

type Key = 0 | 1 | 2 | 3;

let orders = new ShardedCollection(
  2,
  new ChunkMap([
    { from: 0, shard: 0 },
    { from: 2, shard: 0 },
  ]),
);
let inserted: readonly number[] = [];
let moves = 0;
let lost = false;
let twice = false;

export const insert = (key: Key) => {
  if (inserted.length === 3 || inserted.includes(key)) return;
  orders.insert(key);
  inserted = [...inserted, key];
};

export const split = (at: 1 | 3) => {
  orders.split(at);
};

export const startMove = (key: 0 | 2, to: 0 | 1) => {
  if (moves === 2) return;
  orders.startMove(key, to);
  moves += 1;
};

export const finishMove = () => {
  orders.finishMove();
};

export const removeOrphans = () => {
  orders.removeOrphans();
};

export const readAll = () => {
  const found = orders.find(0, 3);
  lost = lost || inserted.some((key) => !found.includes(key));
  twice = twice || found.some((key, index) => found.indexOf(key) !== index);
};

// Invariant: [Module 09 §5](../../../modules/09-sharding.md#5-chunks-move) — a read finds every document, also during and after a move.
export const nothingIsLost = (): boolean => !lost;

// Invariant: [Module 09 §5](../../../modules/09-sharding.md#5-chunks-move) — a read finds no document twice, although two shards can store it.
export const nothingIsDoubled = (): boolean => !twice;
