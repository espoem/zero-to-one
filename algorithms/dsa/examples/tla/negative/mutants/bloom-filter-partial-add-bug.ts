// Seeded bug for the TLA-ts invariant check: add sets only the first of k bits while has checks all k, creating false negatives.
// Copied from ../../../lib/13-probabilistic-and-caches.ts; only the marked defect differs.
export function fnv1a(str: string, seed = 0x811c9dc5): number {
  let hash = seed;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export class BloomFilter {
  readonly m: number;
  readonly k: number;
  private readonly bitArray: Uint8Array;

  constructor(sizeBits: number, numHashes: number) {
    this.m = sizeBits;
    this.k = numHashes;
    this.bitArray = new Uint8Array(Math.ceil(sizeBits / 8));
  }

  add(item: string): void {
    const h1 = fnv1a(item, 0x811c9dc5);
    const h2 = fnv1a(item, 0x9e3779b9);

    for (let i = 0; i < 1; i++) {
      const bitIdx = ((h1 + Math.imul(i, h2)) >>> 0) % this.m;
      const byteIdx = Math.floor(bitIdx / 8);
      const bitOffset = bitIdx % 8;
      this.bitArray[byteIdx]! |= 1 << bitOffset;
    }
  }

  has(item: string): boolean {
    const h1 = fnv1a(item, 0x811c9dc5);
    const h2 = fnv1a(item, 0x9e3779b9);

    for (let i = 0; i < this.k; i++) {
      const bitIdx = ((h1 + Math.imul(i, h2)) >>> 0) % this.m;
      const byteIdx = Math.floor(bitIdx / 8);
      const bitOffset = bitIdx % 8;
      if ((this.bitArray[byteIdx]! & (1 << bitOffset)) === 0) {
        return false; // Guaranteed not in set
      }
    }
    return true; // Probably in set
  }
}
