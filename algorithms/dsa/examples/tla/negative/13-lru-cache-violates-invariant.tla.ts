// Seeded-bug spec: eviction removes the most recently used node instead of the least recently used one, so lruMatchesModel must be violated (exit 12).
// Bounds: capacity 2, keys in {"a", "b", "c"}, values in {1, 2}, operations put and get, at most 4 operations.
// Unmodeled: capacities above 2, TTL expiry, concurrent access. get() reorders the list, so the comparison with the
// recency-ordered model runs inside each action and the invariant reads only the divergence flag and size.
// Implementation: algorithms/dsa/examples/lib/13-probabilistic-and-caches.ts (LRUCache).
import { LRUCache } from './mutants/lru-cache-evict-mru-bug.ts';

let cache = new LRUCache<string, number>(2);
// most-recent first
let model: { key: string; val: number }[] = [];
let diverged = false;
let steps = 0;

export const put = (key: 'a' | 'b' | 'c', val: 1 | 2) => {
  if (steps >= 4) return;
  cache.put(key, val);
  const rest = model.filter((e) => e.key !== key);
  model = [{ key, val }, ...rest].slice(0, 2);
  steps += 1;
};

export const get = (key: 'a' | 'b' | 'c') => {
  if (steps >= 4) return;
  const got = cache.get(key);
  const hit = model.find((e) => e.key === key);
  if (got !== hit?.val) diverged = true;
  if (hit) model = [hit, ...model.filter((e) => e.key !== key)];
  steps += 1;
};

// Invariant: [Module 13 §4.1](../../../modules/13-probabilistic-data-structures-and-randomized-algorithms.md#1-lru-least-recently-used-cache) — the hash map and the recency list hold the same keys, size never exceeds
// capacity, and eviction removes exactly the least recently used key.
export const lruMatchesModel = (): boolean =>
  !diverged && cache.size === model.length && cache.size <= 2;
