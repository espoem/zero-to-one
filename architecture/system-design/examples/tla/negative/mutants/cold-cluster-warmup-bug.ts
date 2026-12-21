// Faithful copy of ColdClusterWarmup from architecture/system-design/examples/lib/system-design-models.ts
// with one seeded bug: read() admits warm-cluster values without checking the delete hold-off.

export class ColdClusterWarmup<V> {
  private readonly cold = new Map<string, V>();
  private readonly holdOffUntil = new Map<string, number>();
  private readonly warm: ReadonlyMap<string, V>;
  private readonly holdOffMs: number;

  constructor(warm: ReadonlyMap<string, V>, holdOffMs = 2_000) {
    if (!Number.isFinite(holdOffMs) || holdOffMs <= 0) {
      throw new RangeError('holdOffMs must be a finite number > 0');
    }
    this.warm = warm;
    this.holdOffMs = holdOffMs;
  }

  deleteInCold(key: string, nowMs: number): void {
    this.cold.delete(key);
    this.holdOffUntil.set(key, nowMs + this.holdOffMs);
  }

  read(
    key: string,
    nowMs: number,
    loadFromDb: () => V,
  ): { value: V; source: 'cold' | 'warm' | 'db' } {
    if (this.cold.has(key)) {
      return { value: this.cold.get(key) as V, source: 'cold' };
    }
    const holdOff = this.holdOffUntil.get(key) ?? -Infinity;
    const warmValue = this.warm.get(key);
    if (warmValue !== undefined && nowMs < holdOff) {
      // Seeded bug: inverts the hold-off comparison, admitting warm values during the delete window.
      this.cold.set(key, warmValue);
      return { value: warmValue, source: 'warm' };
    }
    const dbValue = loadFromDb();
    this.cold.set(key, dbValue);
    return { value: dbValue, source: 'db' };
  }
}
