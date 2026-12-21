// Seeded-bug spec: mutant violates twoTierCacheRespectsRadius with a seeded bug, so exit 12 is expected.
// Bounds: businesses near (0,0) and far (0.003,0.003), query radius 100 m, at most 2 cache queries.
// Unmodeled: GPS jitter sweeps, cache eviction, capacity limits, and multiple precision levels.
// Implementation: architecture/system-design/examples/lib/proximity-models.ts (TwoTierProximityCache).
import { TwoTierProximityCache } from './mutants/two-tier-proximity-cache-bug.ts';

const cache = new TwoTierProximityCache([
  { id: 'b-near', name: 'Near', lat: 0, lon: 0, category: 'c' },
  { id: 'b-far', name: 'Far', lat: 0.003, lon: 0.003, category: 'c' },
]);
let queries = 0;
let lastCount = 0;
let violation = false;

export const query = () => {
  if (queries >= 2) return;
  const res = cache.queryTwoTierGeohashCache(0, 0, 100);
  lastCount = res.length;
  if (res.length > 1) violation = true;
  for (const item of res) {
    if (item.distanceMeters > 100 || item.business.id !== 'b-near') violation = true;
  }
  queries += 1;
};

// Invariant: [Module 22 §4.2](../../../modules/22-proximity-service.md#42-two-tier-geohash-caching-why-raw-lat-lon-cache-keys-fail-0-hit-ratio)
// Both cold and cached two-tier queries return only in-radius businesses from the detail cache.
export const twoTierCacheRespectsRadius = (): boolean => {
  if (violation) return false;
  if (queries === 0) return true;
  return lastCount === 1;
};
