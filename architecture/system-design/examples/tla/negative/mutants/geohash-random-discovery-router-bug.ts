// Faithful copy of GeohashRandomDiscoveryRouter from architecture/system-design/examples/lib/nearby-friends-models.ts
// with one seeded bug: registerOptInUser() never subscribes to the 8 neighboring cells.
import { encodeGeohash } from '../../../lib/system-design-models.ts';
import { haversineMeters } from '../../../lib/proximity-models.ts';
import { FIVE_MILES_METERS } from '../../../lib/nearby-friends-models.ts';
export class GeohashRandomDiscoveryRouter {
  readonly precision: number;
  readonly radiusMeters: number;
  private readonly geohashChannels = new Map<string, Set<string>>(); // geohash -> Set<subscriberUserId>
  private readonly userLocations = new Map<string, { lat: number; lon: number }>();

  constructor(options: { precision?: number; radiusMeters?: number } = {}) {
    this.precision = options.precision ?? 5;
    this.radiusMeters = options.radiusMeters ?? FIVE_MILES_METERS;
  }

  registerOptInUser(
    userId: string,
    lat: number,
    lon: number,
    options: { subscribeNineCellNeighbors: boolean },
  ): string[] {
    this.userLocations.set(userId, { lat, lon });
    const center = encodeGeohash(lat, lon, this.precision);
    const channels = options.subscribeNineCellNeighbors
      ? [center] // Seeded bug: ignores nine-cell neighbors even when opted in.
      : [center];

    for (const ch of channels) {
      let subs = this.geohashChannels.get(ch);
      if (!subs) {
        subs = new Set<string>();
        this.geohashChannels.set(ch, subs);
      }
      subs.add(userId);
    }
    return channels;
  }

  broadcastRandomLocation(
    senderId: string,
    lat: number,
    lon: number,
  ): Array<{ recipientId: string; distanceMeters: number }> {
    this.userLocations.set(senderId, { lat, lon });
    const senderCell = encodeGeohash(lat, lon, this.precision);
    const subscribers = this.geohashChannels.get(senderCell);
    if (!subscribers) return [];

    const matches: Array<{ recipientId: string; distanceMeters: number }> = [];
    for (const recipientId of subscribers) {
      if (recipientId === senderId) continue;
      const recLoc = this.userLocations.get(recipientId);
      if (!recLoc) continue;
      const dist = haversineMeters(recLoc.lat, recLoc.lon, lat, lon);
      if (dist <= this.radiusMeters) {
        matches.push({ recipientId, distanceMeters: dist });
      }
    }
    return matches;
  }
}
