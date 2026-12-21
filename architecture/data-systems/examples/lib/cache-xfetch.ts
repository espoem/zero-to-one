export interface CacheEntry<T> {
  value: T;
  delta: number; // Time in ms taken to compute this value
  expiryTime: number; // Timestamp in ms
}

export class XFetchCache<T> {
  private store = new Map<string, CacheEntry<T>>();
  dbQueryCount = 0;

  get(key: string, _now: number): CacheEntry<T> | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    return entry;
  }

  set(key: string, value: T, ttlMs: number, deltaMs: number, now: number): void {
    this.store.set(key, {
      value,
      delta: deltaMs,
      expiryTime: now + ttlMs,
    });
  }

  /**
   * Evaluates XFetch probabilistic early expiration:
   * Returns true if entry should be recomputed early.
   * Delta - beta * deltaComputation * ln(rand()) > TTL
   * (Equivalent to: now - (expiry - beta * delta * ln(rand())) > 0)
   */
  shouldRecompute(entry: CacheEntry<T>, beta: number, now: number, randomVal?: number): boolean {
    const ttlRemaining = entry.expiryTime - now;
    if (ttlRemaining <= 0) return true; // Hard expired

    const rand = randomVal ?? Math.random();
    // rand in (0, 1]
    const safeRand = Math.max(rand, 0.0001);
    const earlyWindow = -beta * entry.delta * Math.log(safeRand);

    return earlyWindow > ttlRemaining;
  }

  // Simulated database fetch
  computeValue(key: string): string {
    this.dbQueryCount++;
    return `computed_value_for_${key}`;
  }
}
