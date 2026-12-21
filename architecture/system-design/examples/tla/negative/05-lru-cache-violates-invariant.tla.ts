// Seeded-bug spec: mutant violates lruNeverExceedsCapacity with a seeded bug, so exit 12 is expected.
// Bounds: capacity 2, keys k1|k2|k3, values v1|v2, at most 4 set/get steps.
// Unmodeled: capacity >2, key eviction callbacks, concurrent access, and TTL.
// Implementation: architecture/system-design/examples/lib/system-design-models.ts (LruCache).
import { LruCache } from './mutants/lru-cache-bug.ts';

const cache = new LruCache<string, string>(2);
let steps = 0;

export const set = (key: 'k1' | 'k2' | 'k3', value: 'v1' | 'v2') => {
  if (steps >= 4) return;
  cache.set(key, value);
  steps += 1;
};

export const get = (key: 'k1' | 'k2' | 'k3') => {
  if (steps >= 4) return;
  cache.get(key);
  steps += 1;
};

// Invariant: [Module 05 §2.1](../../../modules/05-caching-strategies-and-invalidation.md#21-why-pure-lru-suffers-catastrophic-cache-pollution)
// The LRU map never exceeds its configured capacity after any sequence of sets.
export const lruNeverExceedsCapacity = (): boolean => cache.size <= 2;
