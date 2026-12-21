// Faithful copy of SingleFlightCache from architecture/system-design/examples/lib/system-design-models.ts
// with one seeded bug: concurrent misses do not coalesce on the inFlight map.
export class SingleFlightCache<V> {
  private readonly cache = new Map<string, V>();
  private readonly inFlight = new Map<string, Promise<V>>();

  async getOrLoad(key: string, loader: () => Promise<V>): Promise<V> {
    if (this.cache.has(key)) {
      return this.cache.get(key) as V;
    }
    // Seeded bug: skips checking this.inFlight for an existing pending promise.
    const promise = (async () => {
      try {
        const value = await loader();
        this.cache.set(key, value);
        return value;
      } finally {
        this.inFlight.delete(key);
      }
    })();
    this.inFlight.set(key, promise);
    return promise;
  }
}
