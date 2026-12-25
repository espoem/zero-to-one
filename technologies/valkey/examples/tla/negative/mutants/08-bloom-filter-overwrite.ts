// Seeded bug: identical to ../../../lib/08-bloom-filter.ts except that add() overwrites a byte instead of setting one bit in it.
/** Remembers which items were added, without storing them. It can say yes by mistake, never no. */
export class BloomFilterBug {
  private readonly bytes: number[];
  private readonly bits: number;
  private readonly hashes: number;

  constructor(bits: number, hashes: number) {
    this.bits = bits;
    this.hashes = hashes;
    this.bytes = Array.from({ length: Math.ceil(bits / 8) }, () => 0);
  }

  /** The smallest filter that keeps the rate of false answers for this number of items. */
  static sizedFor(items: number, errorRate: number): BloomFilterBug {
    const bits = Math.ceil((-items * Math.log(errorRate)) / Math.LN2 ** 2);
    return new BloomFilterBug(bits, Math.max(1, Math.round((bits / items) * Math.LN2)));
  }

  get size(): { bits: number; hashes: number } {
    return { bits: this.bits, hashes: this.hashes };
  }

  add(item: string): void {
    for (const position of this.positions(item)) {
      const byte = position >> 3;
      this.bytes[byte] = 1 << (position & 7);
    }
  }

  mayContain(item: string): boolean {
    return this.positions(item).every(
      (position) => ((this.bytes[position >> 3] ?? 0) & (1 << (position & 7))) !== 0,
    );
  }

  /** Two hashes are enough: the others are h1 + i · h2. */
  private positions(item: string): number[] {
    const first = hash(item, 0x811c9dc5);
    const second = hash(item, 0x01000193) | 1;
    return Array.from(
      { length: this.hashes },
      (_, i) => ((first + Math.imul(i, second)) >>> 0) % this.bits,
    );
  }
}

/** FNV-1a with a final step that spreads the last characters over all bits. */
function hash(text: string, seed: number): number {
  let h = seed;
  for (const byte of new TextEncoder().encode(text)) h = Math.imul(h ^ byte, 0x01000193);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}
