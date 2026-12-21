// Seeded-bug mutant of ShrinkingArray: shrink-on-pop copies elements but forgets to halve capacity.
// Copied from examples/lib/01c-shrinking-array.ts; only the seeded line differs.
export class ShrinkingArrayBug {
  cap = 1;
  size = 0;
  copies = 0;
  readonly shrinkAt: number;

  constructor(shrinkAt: number) {
    this.shrinkAt = shrinkAt;
  }

  push(): void {
    if (this.size === this.cap) {
      this.copies += this.size;
      this.cap *= 2;
    }
    this.size++;
  }

  pop(): void {
    this.size--;
    if (this.cap > 1 && this.size <= this.cap * this.shrinkAt) {
      this.copies += this.size;
      // Seeded bug: capacity is not halved after the shrink shrink-copy.
    }
  }
}
