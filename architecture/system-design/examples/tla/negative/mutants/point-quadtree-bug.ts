// Faithful copy of QuadNode/minDistanceToQuadBoundsMeters/PointQuadtree from architecture/system-design/examples/lib/proximity-models.ts
// with one seeded bug: subdivide() drops existing points instead of re-inserting them.
import { haversineMeters, type PoiBusiness } from '../../../lib/proximity-models.ts';

interface RankedBusiness {
  readonly business: PoiBusiness;
  readonly distanceMeters: number;
}

interface QuadBounds {
  readonly latMin: number;
  readonly latMax: number;
  readonly lonMin: number;
  readonly lonMax: number;
}

class QuadNode {
  readonly bounds: QuadBounds;
  readonly depth: number;
  points: PoiBusiness[] = [];
  children: [QuadNode, QuadNode, QuadNode, QuadNode] | null = null;

  constructor(bounds: QuadBounds, depth: number) {
    this.bounds = bounds;
    this.depth = depth;
  }
}

/**
 * Minimum great-circle distance in meters from `(lat, lon)` to any point inside `bounds`.
 */
function minDistanceToQuadBoundsMeters(lat: number, lon: number, bounds: QuadBounds): number {
  const clampedLat = Math.max(bounds.latMin, Math.min(bounds.latMax, lat));
  const clampedLon = Math.max(bounds.lonMin, Math.min(bounds.lonMax, lon));
  return haversineMeters(lat, lon, clampedLat, clampedLon);
}

/**
 * In-memory adaptive Point Quadtree for static/slow-changing POI discovery.
 *  - Recursively subdivides a leaf into 4 quadrants (NW, NE, SW, SE) when its point count
 *    exceeds `maxLeafCapacity` (default 100 in production).
 *  - Supports exact `kNearest` neighbor search via branch-and-bound bounding-box pruning.
 */

export class PointQuadtree {
  private readonly root: QuadNode;
  private readonly maxLeafCapacity: number;
  private readonly maxDepth: number;
  private totalInserted = 0;

  constructor(
    options: {
      maxLeafCapacity?: number;
      maxDepth?: number;
      bounds?: QuadBounds;
    } = {},
  ) {
    this.maxLeafCapacity = options.maxLeafCapacity ?? 100;
    this.maxDepth = options.maxDepth ?? 18;
    this.root = new QuadNode(
      options.bounds ?? { latMin: -90, latMax: 90, lonMin: -180, lonMax: 180 },
      0,
    );
  }

  insert(poi: PoiBusiness): void {
    this.insertIntoNode(this.root, poi);
    this.totalInserted += 1;
  }

  private insertIntoNode(node: QuadNode, poi: PoiBusiness): void {
    if (node.children !== null) {
      const child = this.pickChildQuadrant(node, poi.lat, poi.lon);
      this.insertIntoNode(child, poi);
      return;
    }

    node.points.push(poi);
    if (node.points.length > this.maxLeafCapacity && node.depth < this.maxDepth) {
      this.subdivide(node);
    }
  }

  private subdivide(node: QuadNode): void {
    const { latMin, latMax, lonMin, lonMax } = node.bounds;
    const latMid = (latMin + latMax) / 2;
    const lonMid = (lonMin + lonMax) / 2;
    const nextDepth = node.depth + 1;

    const nw = new QuadNode({ latMin: latMid, latMax, lonMin, lonMax: lonMid }, nextDepth);
    const ne = new QuadNode({ latMin: latMid, latMax, lonMin: lonMid, lonMax }, nextDepth);
    const sw = new QuadNode({ latMin, latMax: latMid, lonMin, lonMax: lonMid }, nextDepth);
    const se = new QuadNode({ latMin, latMax: latMid, lonMin: lonMid, lonMax }, nextDepth);

    node.children = [nw, ne, sw, se];
    // Seeded bug: drops existing points instead of re-inserting them into the new children.
    node.points = [];
  }

  private pickChildQuadrant(node: QuadNode, lat: number, lon: number): QuadNode {
    const [nw, ne, sw, se] = node.children!;
    const latMid = (node.bounds.latMin + node.bounds.latMax) / 2;
    const lonMid = (node.bounds.lonMin + node.bounds.lonMax) / 2;
    if (lat >= latMid) {
      return lon < lonMid ? nw : ne;
    }
    return lon < lonMid ? sw : se;
  }

  getStats(): {
    totalPoints: number;
    leafCount: number;
    maxLeafDepth: number;
    minNonEmptyLeafDepth: number;
  } {
    let leafCount = 0;
    let maxLeafDepth = 0;
    let minNonEmptyLeafDepth = Infinity;

    const walk = (node: QuadNode): void => {
      if (node.children === null) {
        leafCount += 1;
        if (node.depth > maxLeafDepth) maxLeafDepth = node.depth;
        if (node.points.length > 0 && node.depth < minNonEmptyLeafDepth) {
          minNonEmptyLeafDepth = node.depth;
        }
        return;
      }
      for (const child of node.children) walk(child);
    };

    walk(this.root);
    return {
      totalPoints: this.totalInserted,
      leafCount,
      maxLeafDepth,
      minNonEmptyLeafDepth: minNonEmptyLeafDepth === Infinity ? 0 : minNonEmptyLeafDepth,
    };
  }

  /**
   * Branch-and-bound k-Nearest-Neighbor search over the quadtree.
   */
  kNearest(lat: number, lon: number, k: number): RankedBusiness[] {
    if (k <= 0) return [];
    const best: RankedBusiness[] = [];

    const visit = (node: QuadNode): void => {
      const worstBestDist = best.length < k ? Infinity : best[best.length - 1]!.distanceMeters;
      const minPossibleDist = minDistanceToQuadBoundsMeters(lat, lon, node.bounds);
      if (minPossibleDist > worstBestDist) {
        return; // Prune entire quadrant!
      }

      if (node.children === null) {
        for (const pt of node.points) {
          const d = haversineMeters(lat, lon, pt.lat, pt.lon);
          if (best.length < k || d < best[best.length - 1]!.distanceMeters) {
            best.push({ business: pt, distanceMeters: d });
            best.sort(
              (a, b) =>
                a.distanceMeters - b.distanceMeters || a.business.id.localeCompare(b.business.id),
            );
            if (best.length > k) best.pop();
          }
        }
        return;
      }

      // Visit child quadrants in ascending order of their minimum bounding-box distance
      const orderedChildren = [...node.children]
        .map((child) => ({
          child,
          minDist: minDistanceToQuadBoundsMeters(lat, lon, child.bounds),
        }))
        .sort((a, b) => a.minDist - b.minDist);

      for (const { child } of orderedChildren) {
        visit(child);
      }
    };

    visit(this.root);
    return best;
  }
}
