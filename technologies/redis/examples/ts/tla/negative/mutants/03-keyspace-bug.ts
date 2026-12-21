// Faithful copy of LazyExpireStore from technologies/redis/examples/ts/lib/keyspace.ts
// with one seeded bug: get() ignores the TTL and returns the stored value without reclaiming.
export class LazyExpireStore {
  private readonly data = new Map<string, { v: string; exp?: number }>();
  set(k: string, v: string, ttlMs?: number, now = 0): void {
    this.data.set(k, ttlMs === undefined ? { v } : { v, exp: now + ttlMs });
  }
  get(k: string, _now: number): string | null {
    const e = this.data.get(k);
    if (!e) return null;
    return e.v;
  }
  dbsize(): number {
    return this.data.size;
  }
}
