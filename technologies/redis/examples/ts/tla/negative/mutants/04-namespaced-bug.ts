// Faithful copy of NamespacedCache from technologies/redis/examples/ts/lib/cachepatterns.ts
// with one seeded bug: bump() returns the current generation without incrementing it.
export class NamespacedCache {
  private gen = new Map<string, number>();
  readonly store = new Map<string, string>();
  key(ns: string, id: string): string {
    return `cache:${ns}:v${this.gen.get(ns) ?? 1}:${id}`;
  }
  set(ns: string, id: string, v: string): void {
    this.store.set(this.key(ns, id), v);
  }
  get(ns: string, id: string): string | undefined {
    return this.store.get(this.key(ns, id));
  }
  bump(ns: string): number {
    return this.gen.get(ns) ?? 1;
  }
  orphaned(ns: string): number {
    const live = `cache:${ns}:v${this.gen.get(ns) ?? 1}:`;
    return [...this.store.keys()].filter((k) => k.startsWith(`cache:${ns}:`) && !k.startsWith(live))
      .length;
  }
}
