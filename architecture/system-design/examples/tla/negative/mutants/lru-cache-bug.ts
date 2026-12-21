// Faithful copy of LruCache from architecture/system-design/examples/lib/system-design-models.ts
// with one seeded bug: set() never evicts the oldest key when capacity is reached.

export class LruCache<K, V> {
  private readonly capacity: number;
  private readonly map = new Map<K, V>();

  constructor(capacity: number) {
    if (capacity < 1) throw new RangeError('capacity must be >= 1');
    this.capacity = capacity;
  }

  get(key: K): V | undefined {
    if (!this.map.has(key)) return undefined;
    const value = this.map.get(key) as V;
    this.map.delete(key);
    this.map.set(key, value);
    return value;
  }

  set(key: K, value: V): void {
    if (this.map.has(key)) {
      this.map.delete(key);
      this.map.set(key, value);
      return;
    }
    // Seeded bug: omits capacity eviction before inserting a new key.
    this.map.set(key, value);
  }

  get size(): number {
    return this.map.size;
  }
}
