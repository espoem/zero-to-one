// Faithful copy of LeaseCache from architecture/system-design/examples/lib/system-design-models.ts
// with one seeded bug: invalidate() deletes store entry without revoking activeLeases.
export class LeaseCache<V> {
  private readonly store = new Map<string, V>();
  private readonly activeLeases = new Map<string, number>();
  private nextLeaseToken = 1;

  get(key: string): { hit: true; value: V } | { hit: false; leaseToken: number } {
    if (this.store.has(key)) {
      return { hit: true, value: this.store.get(key) as V };
    }
    const leaseToken = this.nextLeaseToken;
    this.nextLeaseToken += 1;
    this.activeLeases.set(key, leaseToken);
    return { hit: false, leaseToken };
  }

  invalidate(key: string): void {
    this.store.delete(key);
    // Seeded bug: outstanding lease is not revoked on invalidation.
  }

  setWithLease(key: string, value: V, leaseToken: number): boolean {
    const validLease = this.activeLeases.get(key);
    if (validLease === undefined || validLease !== leaseToken) {
      return false;
    }
    this.activeLeases.delete(key);
    this.store.set(key, value);
    return true;
  }

  peek(key: string): V | undefined {
    return this.store.get(key);
  }
}
