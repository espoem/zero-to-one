// Faithful copy of WriteBehind from technologies/redis/examples/ts/lib/cachepatterns.ts
// with one seeded bug: a crash reports no lost keys.
export class WriteBehind<V> {
  private buf = new Map<string, V>(); // coalescing: only the latest value per key survives
  readonly flushed: Array<[string, V]> = [];
  acknowledged = 0;
  private readonly maxPending: number;
  constructor(maxPending: number) {
    this.maxPending = maxPending;
  }

  write(key: string, value: V): void {
    if (!this.buf.has(key) && this.buf.size >= this.maxPending)
      throw new Error('backpressure: buffer full');
    this.buf.set(key, value);
    this.acknowledged++;
  }

  flush(): number {
    const n = this.buf.size;
    for (const entry of this.buf) this.flushed.push(entry);
    this.buf.clear();
    return n;
  }

  /** A crash loses whatever has not been flushed; returns the keys whose latest write is lost. */
  crash(): string[] {
    const lost: string[] = [];
    this.buf.clear();
    return lost;
  }
}
