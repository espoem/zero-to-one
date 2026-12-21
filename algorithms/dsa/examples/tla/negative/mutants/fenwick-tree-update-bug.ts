// Seeded bug for the TLA-ts invariant check: add walks every later slot instead of jumping by lowbit, double-counting deltas in prefix sums.
// Copied from ../../../lib/06-trees-and-heaps.ts; only the marked defect differs.
export class FenwickTree {
  private tree: number[];

  constructor(size: number) {
    this.tree = new Array(size + 1).fill(0);
  }

  add(index: number, delta: number): void {
    let i = index + 1; // 1-indexed internally
    while (i < this.tree.length) {
      this.tree[i]! += delta;
      i += 1;
    }
  }

  prefixSum(index: number): number {
    let sum = 0;
    let i = index + 1;
    while (i > 0) {
      sum += this.tree[i]!;
      i -= i & -i; // i - lowbit(i)
    }
    return sum;
  }

  rangeSum(left: number, right: number): number {
    return this.prefixSum(right) - (left > 0 ? this.prefixSum(left - 1) : 0);
  }
}
