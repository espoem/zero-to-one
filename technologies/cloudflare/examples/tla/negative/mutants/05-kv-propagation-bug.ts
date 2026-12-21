// Mutant: propagateInvalidation never evicts PoP caches, so stale cached values survive a central write and invalidation signal.

interface KVCacheEntry<T> {
  value: T | null;
  cachedAtMs: number;
  ttlMs: number;
  metadata?: Record<string, unknown>;
}

export class EdgePoPKVStore<T = unknown> {
  public readonly popId: string;
  private readonly centralStore: CentralKVStore<T>;
  public readonly defaultCacheTtlMs: number;
  private readonly localCache = new Map<string, KVCacheEntry<T>>();

  constructor(popId: string, centralStore: CentralKVStore<T>, defaultCacheTtlMs: number = 60_000) {
    this.popId = popId;
    this.centralStore = centralStore;
    this.defaultCacheTtlMs = defaultCacheTtlMs;
  }

  async get(
    key: string,
    nowMs: number = Date.now(),
  ): Promise<{ value: T | null; hit: 'edge-cache' | 'central' | 'negative-cache' }> {
    const cached = this.localCache.get(key);
    if (cached && nowMs - cached.cachedAtMs < cached.ttlMs) {
      if (cached.value === null) {
        return { value: null, hit: 'negative-cache' };
      }
      return { value: cached.value, hit: 'edge-cache' };
    }

    const centralRecord = this.centralStore.readPrimary(key);
    if (!centralRecord) {
      this.localCache.set(key, {
        value: null,
        cachedAtMs: nowMs,
        ttlMs: this.defaultCacheTtlMs,
      });
      return { value: null, hit: 'negative-cache' };
    }

    this.localCache.set(key, {
      value: centralRecord.value,
      cachedAtMs: nowMs,
      ttlMs: this.defaultCacheTtlMs,
      metadata: centralRecord.metadata,
    });
    return { value: centralRecord.value, hit: 'central' };
  }

  evict(key: string): void {
    this.localCache.delete(key);
  }
}

export class CentralKVStore<T = unknown> {
  private readonly primary = new Map<
    string,
    { value: T; metadata?: Record<string, unknown>; updatedAtMs: number }
  >();
  private readonly pops = new Map<string, EdgePoPKVStore<T>>();

  createPoP(popId: string, cacheTtlMs?: number): EdgePoPKVStore<T> {
    const pop = new EdgePoPKVStore<T>(popId, this, cacheTtlMs);
    this.pops.set(popId, pop);
    return pop;
  }

  put(key: string, value: T, metadata?: Record<string, unknown>, nowMs: number = Date.now()): void {
    this.primary.set(key, { value, metadata, updatedAtMs: nowMs });
  }

  delete(key: string): void {
    this.primary.delete(key);
  }

  readPrimary(
    key: string,
  ): { value: T; metadata?: Record<string, unknown>; updatedAtMs: number } | undefined {
    return this.primary.get(key);
  }

  propagateInvalidation(key: string): void {
    void key;
    void this.primary;
    void this.pops;
  }
}
