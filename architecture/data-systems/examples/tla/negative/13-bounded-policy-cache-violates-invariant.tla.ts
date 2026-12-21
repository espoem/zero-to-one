// Seeded-bug negative spec: omitting write-around invalidation leaves stale entries in cache after DB writes (expected exit 12).
// Bounds: capacity = 2, 3 keys ('a', 'b', 'c'), values in {'v1', 'v2'}, write-around policy, at most 4 steps. Unmodeled: TTL expiry, distributed invalidation lag, concurrent multi-writer races, and write-behind batching.
// Implementation: architecture/data-systems/examples/lib/13-caching-and-deadlocks.ts (BoundedPolicyCache).
import { BoundedPolicyCache } from './mutants/13-bounded-policy-cache.ts';

let db = new Map<string, string>();
let cache = new BoundedPolicyCache<string>(2, db, 'write-around');
let steps = 0;

export const writeKey = (key: 'a' | 'b' | 'c', val: 'v1' | 'v2') => {
  if (steps >= 4) return;
  cache.write(key, val);
  steps += 1;
};

export const readKey = (key: 'a' | 'b' | 'c') => {
  if (steps >= 4) return;
  cache.read(key);
  steps += 1;
};

// Invariant: [Module 09 §1](../../../modules/09-caching-theory-and-consistency.md#4-write-around-no-write-allocate) — cache size never exceeds capacity, and any resident key matches the backing database value (no stale entry survives write-around invalidation).
export const writeAroundBoundedAndCoherent = (): boolean => {
  if (cache.size > 2) return false;
  for (const key of ['a', 'b', 'c']) {
    if (cache.has(key) && cache.peek(key) !== db.get(key)) return false;
  }
  return true;
};
