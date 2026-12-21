import { murmur3x86_32 } from '../../../lib/routing.ts';

// Seeded-bug copy of Hll from examples/lib/aggs.ts: addHash() inserts an extra sentinel into the exact set.
export class HllExactCountBug {
  readonly p: number;
  readonly m: number;
  readonly registers: Uint8Array;
  /** Exact set of hashes while small (HLL++ "linear counting" phase). */
  private exact: Set<number> | null;
  readonly threshold: number;

  /**
   * @param precisionThreshold ES `precision_threshold` (default 3000, max 40000): counts are
   *   expected to be close to exact below it.
   */
  constructor(p = 14, precisionThreshold = 3000) {
    this.p = p;
    this.m = 1 << p;
    this.registers = new Uint8Array(this.m);
    this.threshold = Math.min(precisionThreshold, 40000);
    this.exact = new Set();
  }

  static hash(value: string): number {
    return murmur3x86_32(new Uint8Array(Buffer.from(value, 'utf8'))) >>> 0;
  }

  add(value: string): void {
    this.addHash(HllExactCountBug.hash(value));
  }

  addHash(h: number): void {
    if (this.exact) {
      this.exact.add(h);
      // Seeded bug: also inserts a sentinel hash, overcounting the exact set below the threshold.
      this.exact.add(h === 0 ? 1 : 0);
      if (this.exact.size > this.threshold) this.exact = null;
    }
    const idx = h >>> (32 - this.p);
    const w = (h << this.p) >>> 0;
    const rank = w === 0 ? 32 - this.p + 1 : Math.clz32(w) + 1;
    if (rank > this.registers[idx]!) this.registers[idx] = rank;
  }

  /** Merging = register-wise max; this is what makes the sketch shard-reducible. */
  merge(other: HllExactCountBug): void {
    if (other.p !== this.p) throw new Error('precision mismatch');
    for (let i = 0; i < this.m; i++)
      this.registers[i] = Math.max(this.registers[i]!, other.registers[i]!);
    if (this.exact && other.exact) {
      for (const h of other.exact) this.exact.add(h);
      if (this.exact.size > this.threshold) this.exact = null;
    } else {
      this.exact = null;
    }
  }

  estimate(): number {
    if (this.exact) return this.exact.size;
    const alpha = 0.7213 / (1 + 1.079 / this.m);
    let sum = 0;
    let zeros = 0;
    for (const r of this.registers) {
      sum += 2 ** -r;
      if (r === 0) zeros++;
    }
    const raw = (alpha * this.m * this.m) / sum;
    if (raw <= 2.5 * this.m && zeros > 0) return this.m * Math.log(this.m / zeros); // linear counting
    return raw;
  }

  /** Standard error of HLL: 1.04 / sqrt(m). */
  get standardError(): number {
    return 1.04 / Math.sqrt(this.m);
  }
}
