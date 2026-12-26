// Faithful copy of rev, nextCursor and ScanTable from technologies/redis/examples/ts/lib/keyspace.ts
// with one seeded bug: the cursor counts upwards, so a table that shrinks during the pass hides buckets.
export function rev(v: number, bits: number): number {
  let r = 0;
  for (let i = 0; i < bits; i++) {
    r = (r << 1) | ((v >>> i) & 1);
  }
  return r >>> 0;
}

export function nextCursor(cursor: number, mask: number): number {
  return (cursor + 1) & mask;
}

export class ScanTable {
  buckets: string[][];
  constructor(size: number, keys: string[] = []) {
    this.buckets = Array.from({ length: size }, () => []);
    for (const k of keys) this.insert(k);
  }
  get mask(): number {
    return this.buckets.length - 1;
  }
  static hash(k: string): number {
    // FNV-1a: deterministic, good enough to spread test keys.
    let h = 0x811c9dc5;
    for (let i = 0; i < k.length; i++) {
      h ^= k.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h >>> 0;
  }
  insert(k: string): void {
    this.buckets[ScanTable.hash(k) & this.mask]!.push(k);
  }
  remove(k: string): void {
    const b = this.buckets[ScanTable.hash(k) & this.mask]!;
    const i = b.indexOf(k);
    if (i >= 0) b.splice(i, 1);
  }
  keys(): string[] {
    return this.buckets.flat();
  }
  /** Rebuild at a new power-of-two size (atomic here; Redis does it incrementally). */
  resize(size: number): void {
    const all = this.keys();
    this.buckets = Array.from({ length: size }, () => []);
    for (const k of all) this.insert(k);
  }
  /** One SCAN call visiting one bucket; returns its keys and the next cursor (0 = done). */
  scan(cursor: number): { keys: string[]; cursor: number } {
    const keys = [...this.buckets[cursor & this.mask]!];
    return { keys, cursor: nextCursor(cursor, this.mask) };
  }
}
