// ---------------------------------------------------------------------------
// Amortization: binary counter (potential = number of 1 bits) and shrinking policies
// ---------------------------------------------------------------------------
export function popcount(x: number): number {
  let c = 0;
  for (let v = x; v > 0; v = Math.floor(v / 2)) c += v % 2;
  return c;
}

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
      this.bits[i] = 0;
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
