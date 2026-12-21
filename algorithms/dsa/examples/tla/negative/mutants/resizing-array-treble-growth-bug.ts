// Seeded bug for the TLA-ts invariant check: resize triples capacity instead of doubling, so capacity leaves the power-of-two growth policy.
// Copied from ../../../lib/01-models-and-asymptotics.ts; only the marked defect differs.
export class ResizingArray<T> {
  private buffer: (T | undefined)[];
  private size = 0;
  public totalCopies = 0;
  public totalAllocations = 0;

  constructor(initialCapacity = 1) {
    this.buffer = new Array(initialCapacity);
    this.totalAllocations++;
  }

  push(value: T): void {
    if (this.size === this.buffer.length) {
      // Double capacity
      const newCapacity = this.buffer.length * 3;
      const newBuffer = new Array<T | undefined>(newCapacity);
      this.totalAllocations++;

      for (let i = 0; i < this.size; i++) {
        newBuffer[i] = this.buffer[i];
        this.totalCopies++;
      }
      this.buffer = newBuffer;
    }
    this.buffer[this.size] = value;
    this.size++;
  }

  get length(): number {
    return this.size;
  }

  get capacity(): number {
    return this.buffer.length;
  }
}
