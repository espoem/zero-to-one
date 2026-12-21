// Seeded bug for the TLA-ts invariant check: eviction removes the most recently used node instead of the least recently used one.
// Copied from ../../../lib/13-probabilistic-and-caches.ts; only the marked defect differs.
export interface DNode<K, V> {
  key: K;
  val: V;
  prev: DNode<K, V> | null;
  next: DNode<K, V> | null;
}

export class LRUCache<K, V> {
  private readonly capacity: number;
  private readonly map = new Map<K, DNode<K, V>>();
  private readonly head: DNode<K, V>;
  private readonly tail: DNode<K, V>;

  constructor(capacity: number) {
    this.capacity = capacity;
    this.head = { key: undefined as any, val: undefined as any, prev: null, next: null };
    this.tail = { key: undefined as any, val: undefined as any, prev: null, next: null };
    this.head.next = this.tail;
    this.tail.prev = this.head;
  }

  private removeNode(node: DNode<K, V>): void {
    node.prev!.next = node.next;
    node.next!.prev = node.prev;
  }

  private insertAtHead(node: DNode<K, V>): void {
    node.next = this.head.next;
    node.prev = this.head;
    this.head.next!.prev = node;
    this.head.next = node;
  }

  get(key: K): V | undefined {
    const node = this.map.get(key);
    if (!node) return undefined;
    this.removeNode(node);
    this.insertAtHead(node);
    return node.val;
  }

  put(key: K, val: V): void {
    const existing = this.map.get(key);
    if (existing) {
      existing.val = val;
      this.removeNode(existing);
      this.insertAtHead(existing);
      return;
    }

    if (this.map.size >= this.capacity) {
      // Evict tail.prev (least recently used)
      const lru = this.head.next!;
      this.removeNode(lru);
      this.map.delete(lru.key);
    }

    const newNode: DNode<K, V> = { key, val, prev: null, next: null };
    this.insertAtHead(newNode);
    this.map.set(key, newNode);
  }

  get size(): number {
    return this.map.size;
  }
}
