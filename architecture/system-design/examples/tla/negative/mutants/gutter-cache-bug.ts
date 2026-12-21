// Faithful copy of GutterCache from architecture/system-design/examples/lib/system-design-models.ts
// with one seeded bug: get() serves expired gutter entries without checking expiresAt.

export class GutterCache<V> {
  private readonly primary = new Map<string, V>();
  private readonly gutter = new Map<string, { value: V; expiresAt: number }>();
  private readonly gutterTtlMs: number;
  private readonly now: () => number;
  private dbLoads = 0;

  constructor(gutterTtlMs: number, now: () => number) {
    if (!Number.isFinite(gutterTtlMs) || gutterTtlMs <= 0) {
      throw new RangeError('gutterTtlMs must be a finite number > 0');
    }
    this.gutterTtlMs = gutterTtlMs;
    this.now = now;
  }

  setPrimary(key: string, value: V): void {
    this.primary.set(key, value);
  }

  failPrimary(): void {
    this.primary.clear();
  }

  get(
    key: string,
    loadFromDb: () => V,
  ): { value: V; source: 'primary' | 'gutter' | 'db'; dbLoads: number } {
    if (this.primary.has(key)) {
      return { value: this.primary.get(key) as V, source: 'primary', dbLoads: this.dbLoads };
    }
    const gutterEntry = this.gutter.get(key);
    if (gutterEntry !== undefined) {
      // Seeded bug: ignores expiresAt when serving from gutter.
      return { value: gutterEntry.value, source: 'gutter', dbLoads: this.dbLoads };
    }
    const value = loadFromDb();
    this.dbLoads += 1;
    this.gutter.set(key, { value, expiresAt: this.now() + this.gutterTtlMs });
    return { value, source: 'db', dbLoads: this.dbLoads };
  }
}
