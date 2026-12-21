// Seeded bug for the TLA-ts invariant check: delete empties the slot without backward shifting, so the early-exit lookup misses displaced keys.
// Copied from ../../../lib/03-hashing-and-hash-tables.ts; only the marked defect differs.
export interface HashEntry<K, V> {
  key: K;
  value: V;
  dib: number; // Distance to Initial Bucket
}

export class RobinHoodHashTable<K, V> {
  private table: (HashEntry<K, V> | undefined)[];
  private count = 0;
  private maxLoadFactor = 0.75;

  constructor(initialCapacity = 16) {
    let cap = 1;
    while (cap < initialCapacity) cap <<= 1;
    this.table = new Array(cap);
  }

  get size(): number {
    return this.count;
  }

  get capacity(): number {
    return this.table.length;
  }

  private hash(key: K): number {
    const str = String(key);
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0) & (this.table.length - 1);
  }

  set(key: K, value: V): void {
    if (this.count >= this.table.length * this.maxLoadFactor) {
      this.resize(this.table.length * 2);
    }

    let slot = this.hash(key);
    let entry: HashEntry<K, V> = { key, value, dib: 0 };

    while (true) {
      const existing = this.table[slot];

      if (!existing) {
        // Empty slot found: place entry
        this.table[slot] = entry;
        this.count++;
        return;
      }

      if (existing.key === key) {
        // Overwrite existing key
        existing.value = value;
        return;
      }

      // Robin Hood eviction: if incoming has traveled further than existing occupant, swap!
      if (entry.dib > existing.dib) {
        const temp = existing;
        this.table[slot] = entry;
        entry = temp;
      }

      slot = (slot + 1) & (this.table.length - 1);
      entry.dib++;
    }
  }

  get(key: K): V | undefined {
    let slot = this.hash(key);
    let dib = 0;

    while (true) {
      const entry = this.table[slot];

      if (!entry) return undefined;
      if (entry.key === key) return entry.value;

      // Robin Hood early exit: if current probe distance exceeds slot's DIB, key CANNOT exist!
      if (dib > entry.dib) return undefined;

      slot = (slot + 1) & (this.table.length - 1);
      dib++;
    }
  }

  has(key: K): boolean {
    return this.get(key) !== undefined;
  }

  delete(key: K): boolean {
    let slot = this.hash(key);
    let dib = 0;

    while (true) {
      const entry = this.table[slot];
      if (!entry) return false;
      if (dib > entry.dib) return false;

      if (entry.key === key) {
        // Backward shift deletion: shift subsequent entries backwards until dib === 0
        this.table[slot] = undefined;
        this.count--;

        let currSlot = slot;
        let nextSlot = (currSlot + 1) & (this.table.length - 1);

        while (this.table[nextSlot] && this.table[nextSlot]!.dib > 99) {
          this.table[currSlot] = this.table[nextSlot];
          this.table[currSlot]!.dib--;
          this.table[nextSlot] = undefined;
          currSlot = nextSlot;
          nextSlot = (nextSlot + 1) & (this.table.length - 1);
        }
        return true;
      }

      slot = (slot + 1) & (this.table.length - 1);
      dib++;
    }
  }

  private resize(newCapacity: number): void {
    const oldTable = this.table;
    this.table = new Array(newCapacity);
    this.count = 0;

    for (const entry of oldTable) {
      if (entry) {
        this.set(entry.key, entry.value);
      }
    }
  }
}
