// Faithful copy of SuperTileRoutingIndex from architecture/system-design/examples/lib/maps-models.ts
// with one seeded bug: registerNavigator() omits storing the inverted super-tile bucket.
import { ancestorTile, tileKey, type TileCoord } from '../../../lib/maps-models.ts';
export class SuperTileRoutingIndex {
  private readonly userChainLength = new Map<string, number>();
  private readonly userRouteEdges = new Map<string, ReadonlySet<string>>();
  private readonly invertedBySuperTile = new Map<string, Set<string>>();

  registerNavigator(
    userId: string,
    originTile: TileCoord,
    destTile: TileCoord,
    routeEdges?: readonly string[],
  ): TileCoord[] {
    if (originTile.z !== destTile.z) {
      throw new RangeError('originTile and destTile must share base zoom');
    }
    const chain: TileCoord[] = [];
    let z = originTile.z;
    while (z >= 0) {
      const oAnc = ancestorTile(originTile, z);
      const dAnc = ancestorTile(destTile, z);
      chain.push(oAnc);
      if (oAnc.x === dAnc.x && oAnc.y === dAnc.y) {
        this.userChainLength.set(userId, chain.length);
        if (routeEdges) {
          this.userRouteEdges.set(userId, new Set(routeEdges));
        }
        const key = tileKey(oAnc);
        const bucket = this.invertedBySuperTile.get(key) ?? new Set<string>();
        bucket.add(userId);
        // Seeded bug: never inserts the navigator into the inverted super-tile index.
        return chain;
      }
      z--;
    }
    return chain;
  }

  storedTilesForUser(userId: string): number {
    return this.userChainLength.get(userId) ?? 0;
  }

  /**
   * Stage 1 coarse prefilter: walks up the ancestor pyramid of `incidentTile`
   * (at most `z_base + 1` hash lookups) to find navigators whose enclosing super-tile covers it.
   */
  findCandidateUsers(incidentTile: TileCoord): string[] {
    const impacted = new Set<string>();
    for (let z = incidentTile.z; z >= 0; z--) {
      const anc = ancestorTile(incidentTile, z);
      const users = this.invertedBySuperTile.get(tileKey(anc));
      if (users) {
        for (const u of users) impacted.add(u);
      }
    }
    return [...impacted].sort();
  }

  /**
   * Stage 2 exact route-edge verification: narrows coarse super-tile candidates to
   * navigators whose active route actually traverses `incidentEdgeId`.
   */
  findImpactedUsers(incidentTile: TileCoord, incidentEdgeId: string): string[] {
    return this.findCandidateUsers(incidentTile).filter((uid) =>
      this.userRouteEdges.get(uid)?.has(incidentEdgeId),
    );
  }
}
