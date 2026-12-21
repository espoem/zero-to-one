export class BucketKeyCache<T> {
  private cached: T | null = null;
  public loadCount = 0;

  public get size(): number {
    return this.cached === null ? 0 : 1;
  }

  public resolve(load: () => T): T {
    if (this.cached === null) {
      this.loadCount += 1;
      this.cached = load();
    }
    return this.cached;
  }
}
