// Seeded-bug spec: mutant violates proximitySearchRespectsRadius with a seeded bug, so exit 12 is expected.
// Bounds: one far POI at (0.003, 0.003) within the precision-6 neighborhood, origin search at (0,0) with radius 100 m, at most 3 steps.
// Unmodeled: many POIs, precision step-down in sparse areas, GPS jitter, and concurrent upserts.
// Implementation: architecture/system-design/examples/lib/proximity-models.ts (GeohashProximityIndex).
import { GeohashProximityIndex } from './mutants/geohash-proximity-index-bug.ts';

let index = new GeohashProximityIndex();
let seeded = false;
let searched = false;
let resultCount = 0;
let violation = false;

export const seedFarBusiness = () => {
  if (seeded) return;
  index.upsertBusiness({ id: 'b-far', name: 'Far', lat: 0.003, lon: 0.003, category: 'c' });
  seeded = true;
};

export const searchNearby = () => {
  if (!seeded || searched) return;
  const res = index.searchNearby({ lat: 0, lon: 0, radiusMeters: 100 });
  resultCount = res.results.length;
  for (const item of res.results) {
    if (item.distanceMeters > 100) violation = true;
  }
  searched = true;
};

// Invariant: [Module 22 §3.3](../../../modules/22-proximity-service.md#33-option-3-geohash-morton-z-order-curve-precision-mapping--9-cell-query)
// Haversine post-filtering excludes a same-cell corner candidate whose exact distance exceeds the radius.
export const proximitySearchRespectsRadius = (): boolean => {
  if (violation) return false;
  if (!searched) return true;
  return resultCount === 0;
};
