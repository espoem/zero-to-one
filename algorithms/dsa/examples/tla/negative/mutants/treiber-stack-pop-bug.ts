// Seeded bug for the TLA-ts invariant check: pop returns the top value but never advances top.
// Copied from ../../../lib/14-concurrency-and-interview.ts; only the marked defect differs.
export interface StackNode<T> {
  value: T;
  next: StackNode<T> | null;
}

export class TreiberStack<T> {
  private top: StackNode<T> | null = null;
  private opCount = 0;

  push(value: T): void {
    const newNode: StackNode<T> = { value, next: null };
    // Atomic CAS emulation
    while (true) {
      const oldTop = this.top;
      newNode.next = oldTop;
      this.opCount++;
      if (this.top === oldTop) {
        this.top = newNode;
        return;
      }
    }
  }

  pop(): T | null {
    while (true) {
      const oldTop = this.top;
      this.opCount++;
      if (oldTop === null) return null;
      // oxlint-disable-next-line no-unused-vars -- seeded bug leaves top at oldTop instead of advancing to nextNode
      const nextNode = oldTop.next;
      if (this.top === oldTop) {
        this.top = oldTop;
        return oldTop.value;
      }
    }
  }

  isEmpty(): boolean {
    return this.top === null;
  }
}
