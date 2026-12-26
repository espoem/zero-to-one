// Faithful copy of NearbyFriendsPubSubRouter from architecture/system-design/examples/lib/nearby-friends-models.ts
// with one seeded bug: exiting the radius emits LEFT_RADIUS without removing the friend from the visible set.
import { haversineMeters } from '../../../lib/proximity-models.ts';
import {
  FIVE_MILES_METERS,
  LocationCacheWithTtl,
  quantizeDistanceMiles,
} from '../../../lib/nearby-friends-models.ts';

interface WsClientNotification {
  readonly recipientUserId: string;
  readonly friendId: string;
  readonly type: 'NEARBY_UPDATE' | 'LEFT_RADIUS';
  readonly distanceMeters: number;
  readonly quantizedDistanceMiles: number;
  readonly timestampMs: number;
}
export class NearbyFriendsPubSubRouter {
  readonly radiusMeters: number;
  readonly exitRadiusMeters: number;
  readonly locationCache: LocationCacheWithTtl;
  private readonly wsLocalCoords = new Map<string, { lat: number; lon: number }>();
  private readonly channelSubscribers = new Map<string, Set<string>>(); // publisherId -> Set<subscriberUserId>
  private readonly currentlyVisibleFriends = new Map<string, Set<string>>(); // userId -> Set<visibleFriendId>
  readonly clientInbox = new Map<string, WsClientNotification[]>();
  readonly historyLog: Array<{ userId: string; lat: number; lon: number; timestampMs: number }> =
    [];

  constructor(options: { radiusMeters?: number; exitRadiusMeters?: number; ttlMs?: number } = {}) {
    this.radiusMeters = options.radiusMeters ?? FIVE_MILES_METERS;
    this.exitRadiusMeters = options.exitRadiusMeters ?? this.radiusMeters;
    this.locationCache = new LocationCacheWithTtl(options.ttlMs ?? 600_000);
  }

  connectClient(options: {
    userId: string;
    lat: number;
    lon: number;
    friendIds: readonly string[];
    nowMs: number;
  }): WsClientNotification[] {
    this.locationCache.setLocation(options.userId, options.lat, options.lon, options.nowMs);
    this.wsLocalCoords.set(options.userId, { lat: options.lat, lon: options.lon });
    this.historyLog.push({
      userId: options.userId,
      lat: options.lat,
      lon: options.lon,
      timestampMs: options.nowMs,
    });
    this.currentlyVisibleFriends.set(options.userId, new Set());
    this.clientInbox.set(options.userId, []);

    // A new session starts from the current friend list, not from the subscriptions of the old one.
    for (const subscribers of this.channelSubscribers.values()) subscribers.delete(options.userId);
    for (const friendId of options.friendIds) {
      this.subscribeChannel(options.userId, friendId);
    }

    // Initialization seed: pipelined MGET from TTL Location Cache for all friends
    const activeFriends = this.locationCache.mgetActiveLocations(options.friendIds, options.nowMs);
    const initialNearby: WsClientNotification[] = [];

    for (const fLoc of activeFriends) {
      const dist = haversineMeters(options.lat, options.lon, fLoc.lat, fLoc.lon);
      if (dist <= this.radiusMeters) {
        this.currentlyVisibleFriends.get(options.userId)!.add(fLoc.userId);
        const msg: WsClientNotification = {
          recipientUserId: options.userId,
          friendId: fLoc.userId,
          type: 'NEARBY_UPDATE',
          distanceMeters: dist,
          quantizedDistanceMiles: quantizeDistanceMiles(dist),
          timestampMs: fLoc.updatedAtMs,
        };
        initialNearby.push(msg);
        this.clientInbox.get(options.userId)!.push(msg);
      }
    }

    return initialNearby;
  }

  addFriend(userId: string, newFriendId: string): void {
    this.subscribeChannel(userId, newFriendId);
  }

  removeFriend(userId: string, exFriendId: string): void {
    this.channelSubscribers.get(exFriendId)?.delete(userId);
    this.currentlyVisibleFriends.get(userId)?.delete(exFriendId);
  }

  private subscribeChannel(subscriberUserId: string, publisherFriendId: string): void {
    let subs = this.channelSubscribers.get(publisherFriendId);
    if (!subs) {
      subs = new Set<string>();
      this.channelSubscribers.set(publisherFriendId, subs);
    }
    subs.add(subscriberUserId);
  }

  publishLocationUpdate(
    userId: string,
    lat: number,
    lon: number,
    nowMs: number,
  ): WsClientNotification[] {
    // 1. Persist to Location History DB, refresh TTL Location Cache, and update local WS memory
    this.historyLog.push({ userId, lat, lon, timestampMs: nowMs });
    this.locationCache.setLocation(userId, lat, lon, nowMs);
    this.wsLocalCoords.set(userId, { lat, lon });

    // 2. SPUBLISH to `user_ch:{userId}` -> fan out to all subscribed online friend WS gateways
    const subscribers = this.channelSubscribers.get(userId);
    if (!subscribers) return [];

    const delivered: WsClientNotification[] = [];
    for (const friendUserId of subscribers) {
      const friendCoords = this.wsLocalCoords.get(friendUserId);
      const friendActive = this.locationCache.getLocation(friendUserId, nowMs);
      if (!friendCoords || !friendActive) continue;

      const dist = haversineMeters(friendCoords.lat, friendCoords.lon, lat, lon);
      const visibleSet = this.currentlyVisibleFriends.get(friendUserId)!;

      if (dist <= this.radiusMeters || (visibleSet.has(userId) && dist <= this.exitRadiusMeters)) {
        visibleSet.add(userId);
        const msg: WsClientNotification = {
          recipientUserId: friendUserId,
          friendId: userId,
          type: 'NEARBY_UPDATE',
          distanceMeters: dist,
          quantizedDistanceMiles: quantizeDistanceMiles(dist),
          timestampMs: nowMs,
        };
        this.clientInbox.get(friendUserId)!.push(msg);
        delivered.push(msg);
      } else if (visibleSet.has(userId)) {
        // Friend just walked/drove outside the exitRadiusMeters deadband -> notify client to remove pin!
        // Seeded bug: keeps the friend visible after sending LEFT_RADIUS.
        const exitMsg: WsClientNotification = {
          recipientUserId: friendUserId,
          friendId: userId,
          type: 'LEFT_RADIUS',
          distanceMeters: dist,
          quantizedDistanceMiles: quantizeDistanceMiles(dist),
          timestampMs: nowMs,
        };
        this.clientInbox.get(friendUserId)!.push(exitMsg);
        delivered.push(exitMsg);
      }
    }

    return delivered;
  }
}
