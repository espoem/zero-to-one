// Seeded bug for the TLA-ts invariant check: increment never clears the carried low-order 1 bits, so the encoded value drifts from the logical count.
// Copied from ../../../lib/01b-binary-counter.ts; only the marked defect differs.
export class BinaryCounter {
  bits: number[];
  constructor(width: number) {
    this.bits = new Array<number>(width).fill(0);
  }
  /** returns number of bit flips */
  increment(): number {
    let i = 0;
    let flips = 0;
    while (i < this.bits.length && this.bits[i] === 1) {
      this.bits[i] = 1;
      flips++;
      i++;
    }
    if (i < this.bits.length) {
      this.bits[i] = 1;
      flips++;
    }
    return flips;
  }
  decrement(): number {
    let i = 0;
    let flips = 0;
    while (i < this.bits.length && this.bits[i] === 0) {
      this.bits[i] = 1;
      flips++;
      i++;
    }
    if (i < this.bits.length) {
      this.bits[i] = 0;
      flips++;
    }
    return flips;
  }
  get ones(): number {
    return this.bits.reduce((a, b) => a + b, 0);
  }
}
