// Faithful copy of TwoTierProximityCache from architecture/system-design/examples/lib/proximity-models.ts
// with one seeded bug: queryTwoTierGeohashCache() skips the radius check.
import { encodeGeohash, geohashNeighbors } from '../../../lib/system-design-models.ts';
import {
  GeohashProximityIndex,
  geohashPrecisionForRadius,
  haversineMeters,
  type PoiBusiness,
} from '../../../lib/proximity-models.ts';

interface RankedBusiness {
  readonly business: PoiBusiness;
  readonly distanceMeters: number;
}
export class TwoTierProximityCache {
  private readonly index: GeohashProximityIndex;
  private readonly businesses = new Map<string, PoiBusiness>();
  private readonly geohashListCache = new Map<string, string[]>();
  private readonly businessDetailCache = new Map<string, PoiBusiness>();
  private readonly naiveRawCoordCache = new Map<string, RankedBusiness[]>();

  geohashCellHits = 0;
  geohashCellMisses = 0;
  naiveCoordHits = 0;
  naiveCoordMisses = 0;

  constructor(businesses: readonly PoiBusiness[]) {
    this.index = new GeohashProximityIndex();
    for (const b of businesses) {
      this.businesses.set(b.id, b);
      this.index.upsertBusiness(b);
    }
  }

  queryNaiveRawCoordinates(lat: number, lon: number, radiusMeters: number): RankedBusiness[] {
    // Raw 6-decimal GPS coordinates (~0.11 m resolution) drift on every micro-movement
    const rawKey = `${lat.toFixed(6)}:${lon.toFixed(6)}:${radiusMeters}`;
    const cached = this.naiveRawCoordCache.get(rawKey);
    if (cached) {
      this.naiveCoordHits += 1;
      return cached;
    }
    this.naiveCoordMisses += 1;
    const computed = this.index.searchNearby({ lat, lon, radiusMeters }).results;
    this.naiveRawCoordCache.set(rawKey, computed);
    return computed;
  }

  queryTwoTierGeohashCache(lat: number, lon: number, radiusMeters: number): RankedBusiness[] {
    const precision = geohashPrecisionForRadius(radiusMeters);
    const center = encodeGeohash(lat, lon, precision);
    const cells = [center, ...geohashNeighbors(center)];
    const candidateIds = new Set<string>();

    for (const cell of cells) {
      const cacheKey = `geohash:${precision}:${cell}`;
      let cellIds = this.geohashListCache.get(cacheKey);
      if (cellIds !== undefined) {
        this.geohashCellHits += 1;
      } else {
        this.geohashCellMisses += 1;
        // Populate cell list from backing index
        cellIds = [];
        for (const b of this.businesses.values()) {
          if (encodeGeohash(b.lat, b.lon, precision) === cell) {
            cellIds.push(b.id);
          }
        }
        this.geohashListCache.set(cacheKey, cellIds);
      }
      for (const id of cellIds) candidateIds.add(id);
    }

    const results: RankedBusiness[] = [];
    for (const id of candidateIds) {
      let biz = this.businessDetailCache.get(id);
      if (!biz) {
        biz = this.businesses.get(id)!;
        this.businessDetailCache.set(id, biz);
      }
      const distanceMeters = haversineMeters(lat, lon, biz.lat, biz.lon);
      if (distanceMeters >= 0) {
        // Seeded bug: admits every candidate without radius check.
        results.push({ business: biz, distanceMeters });
      }
    }

    return results.sort(
      (a, b) => a.distanceMeters - b.distanceMeters || a.business.id.localeCompare(b.business.id),
    );
  }
}
