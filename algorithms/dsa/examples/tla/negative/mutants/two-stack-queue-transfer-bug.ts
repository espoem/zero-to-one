// Seeded bug for the TLA-ts invariant check: the transfer drains the inbox from the bottom, so the outbox is not reversed and dequeue returns the newest item.
// Copied from ../../../lib/02b-queues-and-min-stack.ts; only the marked defect differs.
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
        this.outbox.push(this.inbox.shift() as T);
        this.transfers++;
        this.lastTransfer++;
      }
    }
    return this.outbox.pop();
  }
}
