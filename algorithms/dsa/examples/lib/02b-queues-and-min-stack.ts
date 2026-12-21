// ---------------------------------------------------------------------------
// 3. Head-index queue with compaction: amortized O(1)
// ---------------------------------------------------------------------------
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
    const x = this.items[this.head];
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

// ---------------------------------------------------------------------------
// 4. Two-stack queue and min-stack
// ---------------------------------------------------------------------------
export class TwoStackQueue<T> {
  private inbox: T[] = [];
  private outbox: T[] = [];
  transfers = 0;
  lastTransfer = 0;
  enqueue(x: T): void {
    this.inbox.push(x);
  }
  dequeue(): T | undefined {
    this.lastTransfer = 0;
    if (this.outbox.length === 0) {
      while (this.inbox.length > 0) {
        this.outbox.push(this.inbox.pop() as T);
        this.transfers++;
        this.lastTransfer++;
      }
    }
    return this.outbox.pop();
  }
}

export class MinStack {
  private data: number[] = [];
  private mins: number[] = []; // mins[i] = min(data[0..i])
  push(x: number): void {
    this.data.push(x);
    this.mins.push(this.mins.length === 0 ? x : Math.min(x, this.mins[this.mins.length - 1]!));
  }
  pop(): number | undefined {
    this.mins.pop();
    return this.data.pop();
  }
  min(): number | undefined {
    return this.mins[this.mins.length - 1];
  }
}
