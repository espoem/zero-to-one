// Faithful copy of GeohashProximityIndex from architecture/system-design/examples/lib/proximity-models.ts
// with one seeded bug: searchNearby() skips the exact radius post-filter.
import { encodeGeohash, geohashNeighbors } from '../../../lib/system-design-models.ts';
import {
  geohashPrecisionForRadius,
  haversineMeters,
  type PoiBusiness,
} from '../../../lib/proximity-models.ts';

interface RankedBusiness {
  readonly business: PoiBusiness;
  readonly distanceMeters: number;
}
export class GeohashProximityIndex {
  private readonly businesses = new Map<string, PoiBusiness>();
  private readonly bucketsByPrecision = new Map<number, Map<string, Set<string>>>([
    [4, new Map()],
    [5, new Map()],
    [6, new Map()],
  ]);

  upsertBusiness(poi: PoiBusiness): void {
    const existing = this.businesses.get(poi.id);
    if (existing) {
      for (const p of [4, 5, 6] as const) {
        const oldHash = encodeGeohash(existing.lat, existing.lon, p);
        this.bucketsByPrecision.get(p)?.get(oldHash)?.delete(poi.id);
      }
    }

    this.businesses.set(poi.id, poi);
    for (const p of [4, 5, 6] as const) {
      const hash = encodeGeohash(poi.lat, poi.lon, p);
      const table = this.bucketsByPrecision.get(p)!;
      let bucket = table.get(hash);
      if (!bucket) {
        bucket = new Set<string>();
        table.set(hash, bucket);
      }
      bucket.add(poi.id);
    }
  }

  searchNearby(options: {
    lat: number;
    lon: number;
    radiusMeters: number;
    minCandidatesBeforeFallback?: number;
    skipHaversinePostFilterBug?: boolean;
  }): {
    results: RankedBusiness[];
    precisionUsed: number;
    cellsQueried: string[];
    rawCandidateCount: number;
  } {
    let precision: number = geohashPrecisionForRadius(options.radiusMeters);
    const minCandidates = options.minCandidatesBeforeFallback ?? 1;

    let cellsQueried: string[] = [];
    const candidateIds = new Set<string>();

    while (precision >= 4) {
      const center = encodeGeohash(options.lat, options.lon, precision);
      cellsQueried = [center, ...geohashNeighbors(center)];
      candidateIds.clear();

      const table = this.bucketsByPrecision.get(precision)!;
      for (const cell of cellsQueried) {
        const ids = table.get(cell);
        if (ids) {
          for (const id of ids) candidateIds.add(id);
        }
      }

      if (candidateIds.size >= minCandidates || precision === 4) {
        break;
      }
      precision -= 1;
    }

    const results: RankedBusiness[] = [];
    for (const id of candidateIds) {
      const biz = this.businesses.get(id)!;
      const distanceMeters = haversineMeters(options.lat, options.lon, biz.lat, biz.lon);
      if (options.skipHaversinePostFilterBug || distanceMeters >= 0) {
        // Seeded bug: skips radius post-filter.
        results.push({ business: biz, distanceMeters });
      }
    }

    results.sort(
      (a, b) => a.distanceMeters - b.distanceMeters || a.business.id.localeCompare(b.business.id),
    );

    return {
      results,
      precisionUsed: precision,
      cellsQueried,
      rawCandidateCount: candidateIds.size,
    };
  }
}
