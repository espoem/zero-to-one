// Seeded-bug spec: invalidate fails to revoke activeLeases, so leaseCachePreventsStaleWrite must fail (exit 12).
// Bounds: one key 'k', values v1|v2, lease tokens 1|2|3|4, at most 4 actions.
// Unmodeled: multiple keys, concurrent interleavings between miss and setWithLease beyond explicit action order, TTL expiration, and thundering-herd backoff.
// Implementation: architecture/system-design/examples/lib/system-design-models.ts (LeaseCache).
import { LeaseCache } from './mutants/lease-cache-bug.ts';

let cache = new LeaseCache<string>();
let steps = 0;
let activeToken: 0 | 1 | 2 | 3 | 4 = 0;
let cachedValue: 'none' | 'v1' | 'v2' = 'none';
let violation = false;

export const read = () => {
  if (steps >= 4) return;
  const res = cache.get('k');
  if (res.hit) {
    if (res.value !== cachedValue) violation = true;
  } else {
    if (cachedValue !== 'none') violation = true;
    if (
      res.leaseToken === 1 ||
      res.leaseToken === 2 ||
      res.leaseToken === 3 ||
      res.leaseToken === 4
    ) {
      activeToken = res.leaseToken;
    } else {
      violation = true;
    }
  }
  steps += 1;
};

export const invalidate = () => {
  if (steps >= 4) return;
  cache.invalidate('k');
  activeToken = 0;
  cachedValue = 'none';
  steps += 1;
};

export const fill = (token: 1 | 2 | 3 | 4, value: 'v1' | 'v2') => {
  if (steps >= 4) return;
  const accepted = cache.setWithLease('k', value, token);
  const shouldAccept = activeToken !== 0 && token === activeToken;
  if (accepted !== shouldAccept) violation = true;
  if (accepted) {
    cachedValue = value;
    activeToken = 0;
  }
  steps += 1;
};

// Invariant: [Module 05 §3.2.1](../../../modules/05-caching-strategies-and-invalidation.md#321-production-architecture-around-leases-and-invalidation-facebook-memcache-nsdi-2013)
// Only the latest unrevoked lease token may populate a missed key; invalidate revokes any
// outstanding lease, and peek always matches the model's committed value.
export const leaseCachePreventsStaleWrite = (): boolean => {
  if (violation) return false;
  const peeked = cache.peek('k');
  if (cachedValue === 'none') return peeked === undefined;
  return peeked === cachedValue;
};
