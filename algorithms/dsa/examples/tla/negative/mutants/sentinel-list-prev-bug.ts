// Seeded bug for the TLA-ts invariant check: popFront forgets to repoint the successor prev link, so a later pushBack splices after a removed node.
// Copied from ../../../lib/02-linear-structures-and-deque.ts; only the marked defect differs.
export class ListNode<T> {
  value: T;
  prev: ListNode<T>;
  next: ListNode<T>;

  constructor(value: T, prev?: ListNode<T>, next?: ListNode<T>) {
    this.value = value;
    this.prev = prev ?? this;
    this.next = next ?? this;
  }
}

export class SentinelLinkedList<T> {
  private sentinel: ListNode<T>;
  private count = 0;

  constructor() {
    this.sentinel = new ListNode<T>(undefined as unknown as T);
    this.sentinel.next = this.sentinel;
    this.sentinel.prev = this.sentinel;
  }

  get length(): number {
    return this.count;
  }

  pushBack(val: T): void {
    const node = new ListNode(val, this.sentinel.prev, this.sentinel);
    this.sentinel.prev.next = node;
    this.sentinel.prev = node;
    this.count++;
  }

  popFront(): T | undefined {
    if (this.count === 0) return undefined;
    const first = this.sentinel.next;
    this.sentinel.next = first.next;
    this.count--;
    return first.value;
  }

  toArray(): T[] {
    const result: T[] = [];
    let curr = this.sentinel.next;
    while (curr !== this.sentinel) {
      result.push(curr.value);
      curr = curr.next;
    }
    return result;
  }
}
