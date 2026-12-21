// Faithful copy of rev, nextCursor and ScanTable from technologies/redis/examples/ts/lib/keyspace.ts
// with one seeded bug: nextCursor advances by two buckets instead of the reverse-binary increment,
// so a full SCAN traversal omits half the buckets.
export function rev(v: number, bits: number): number {
  let r = 0;
  for (let i = 0; i < bits; i++) {
    r = (r << 1) | ((v >>> i) & 1);
  }
  return r >>> 0;
}

export function nextCursor(cursor: number, mask: number): number {
  return (cursor + 2) & mask;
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
  resize(size: number): void {
    const all = this.keys();
    this.buckets = Array.from({ length: size }, () => []);
    for (const k of all) this.insert(k);
  }
  scan(cursor: number): { keys: string[]; cursor: number } {
    const keys = [...this.buckets[cursor & this.mask]!];
    return { keys, cursor: nextCursor(cursor, this.mask) };
  }
}
