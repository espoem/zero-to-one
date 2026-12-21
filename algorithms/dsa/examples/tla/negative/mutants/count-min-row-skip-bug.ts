// Seeded bug for the TLA-ts invariant check: increment updates only the first row, so the row minimum underestimates.
// Copied from ../../../lib/13-probabilistic-and-caches.ts; only the marked defect differs.
export function fnv1a(str: string, seed = 0x811c9dc5): number {
  let hash = seed;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export class CountMinSketch {
  readonly width: number;
  readonly depth: number;
  private readonly matrix: number[][];

  constructor(width: number, depth: number) {
    this.width = width;
    this.depth = depth;
    this.matrix = Array.from({ length: depth }, () => new Array<number>(width).fill(0));
  }

  increment(item: string, count = 1): void {
    for (let d = 0; d < 1; d++) {
      const h = fnv1a(item, 0x811c9dc5 + d * 0x9e3779b9) % this.width;
      this.matrix[d]![h]! += count;
    }
  }

  estimate(item: string): number {
    let minFreq = Infinity;
    for (let d = 0; d < this.depth; d++) {
      const h = fnv1a(item, 0x811c9dc5 + d * 0x9e3779b9) % this.width;
      minFreq = Math.min(minFreq, this.matrix[d]![h]!);
    }
    return minFreq;
  }
}
