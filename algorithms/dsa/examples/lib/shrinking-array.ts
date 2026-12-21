// Shrink-on-pop dynamic array used to compare shrink thresholds (cap/2 thrashes, cap/4 is amortized O(1)).
export class ShrinkingArray {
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
      this.cap = Math.max(1, Math.floor(this.cap / 2));
    }
  }
}
