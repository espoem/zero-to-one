// Faithful copy of BucketKeyCache from technologies/aws/examples/lib/10-s3-bucket-key-cache.ts
// with one seeded bug: resolve always reloads instead of returning the cached key.
export class BucketKeyCache<T> {
  private cached: T | null = null;
  public loadCount = 0;

  public get size(): number {
    return this.cached === null ? 0 : 1;
  }

  public resolve(load: () => T): T {
    // Seeded bug: cache lookup guard removed, so every resolve reloads.
    this.loadCount += 1;
    this.cached = load();
    return this.cached;
  }
}
