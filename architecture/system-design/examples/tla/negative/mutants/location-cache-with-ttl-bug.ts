// Faithful copy of LocationCacheWithTtl from architecture/system-design/examples/lib/nearby-friends-models.ts
// with one seeded bug: getLocation() treats nowMs === expiresAtMs as still live.

interface CachedLocation {
  readonly userId: string;
  readonly lat: number;
  readonly lon: number;
  readonly updatedAtMs: number;
  readonly expiresAtMs: number;
}
export class LocationCacheWithTtl {
  readonly ttlMs: number;
  private readonly store = new Map<string, CachedLocation>();

  constructor(ttlMs = 600_000) {
    if (ttlMs <= 0) throw new RangeError('ttlMs must be > 0');
    this.ttlMs = ttlMs;
  }

  setLocation(userId: string, lat: number, lon: number, nowMs: number): void {
    this.store.set(userId, {
      userId,
      lat,
      lon,
      updatedAtMs: nowMs,
      expiresAtMs: nowMs + this.ttlMs,
    });
  }

  getLocation(userId: string, nowMs: number): CachedLocation | null {
    const entry = this.store.get(userId);
    if (!entry) return null;
    if (nowMs > entry.expiresAtMs) {
      // Seeded bug: boundary equality serves an expired entry.
      this.store.delete(userId);
      return null;
    }
    return entry;
  }

  mgetActiveLocations(userIds: readonly string[], nowMs: number): CachedLocation[] {
    const active: CachedLocation[] = [];
    for (const id of userIds) {
      const loc = this.getLocation(id, nowMs);
      if (loc) active.push(loc);
    }
    return active;
  }
}
