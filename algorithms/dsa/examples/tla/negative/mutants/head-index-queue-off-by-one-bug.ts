// Seeded bug for the TLA-ts invariant check: dequeue reads the slot after head instead of the head slot, skipping the FIFO front.
// Copied from ../../../lib/02b-queues-and-min-stack.ts; only the marked defect differs.
export class HeadIndexQueue<T> {
  private items: T[] = [];
  private head = 0;
  moved = 0;
  get length(): number {
    return this.items.length - this.head;
  }
  enqueue(x: T): void {
    this.items.push(x);
  }
  dequeue(): T | undefined {
    if (this.head === this.items.length) return undefined;
    const x = this.items[this.head + 1];
    this.items[this.head] = undefined as T; // release reference for GC
    this.head++;
    if (this.head >= 32 && this.head * 2 >= this.items.length) {
      this.moved += this.items.length - this.head;
      this.items = this.items.slice(this.head);
      this.head = 0;
    }
    return x;
  }
}
