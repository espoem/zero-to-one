/**
 * 32-bit FNV-1a Hash helper.
 */
export function fnv1a(str: string, seed = 0x811c9dc5): number {
  let hash = seed;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Space-efficient Bloom Filter using Kirsch-Mitzenmacher 2-hash optimization.
 */
export class BloomFilter {
  readonly m: number;
  readonly k: number;
  private readonly bitArray: Uint8Array;

  constructor(sizeBits: number, numHashes: number) {
    this.m = sizeBits;
    this.k = numHashes;
    this.bitArray = new Uint8Array(Math.ceil(sizeBits / 8));
  }

  add(item: string): void {
    const h1 = fnv1a(item, 0x811c9dc5);
    const h2 = fnv1a(item, 0x9e3779b9);

    for (let i = 0; i < this.k; i++) {
      const bitIdx = ((h1 + Math.imul(i, h2)) >>> 0) % this.m;
      const byteIdx = Math.floor(bitIdx / 8);
      const bitOffset = bitIdx % 8;
      this.bitArray[byteIdx]! |= 1 << bitOffset;
    }
  }

  has(item: string): boolean {
    const h1 = fnv1a(item, 0x811c9dc5);
    const h2 = fnv1a(item, 0x9e3779b9);

    for (let i = 0; i < this.k; i++) {
      const bitIdx = ((h1 + Math.imul(i, h2)) >>> 0) % this.m;
      const byteIdx = Math.floor(bitIdx / 8);
      const bitOffset = bitIdx % 8;
      if ((this.bitArray[byteIdx]! & (1 << bitOffset)) === 0) {
        return false; // Guaranteed not in set
      }
    }
    return true; // Probably in set
  }
}

/**
 * Count-Min Sketch for streaming frequency estimation.
 */
export class CountMinSketch {
  readonly width: number;
  readonly depth: number;
  private readonly matrix: number[][];

  constructor(width: number, depth: number) {
    this.width = width;
    this.depth = depth;
    this.matrix = Array.from({ length: depth }, () => new Array<number>(width).fill(0));
  }

  increment(item: string, count = 1): void {
    for (let d = 0; d < this.depth; d++) {
      const h = fnv1a(item, 0x811c9dc5 + d * 0x9e3779b9) % this.width;
      this.matrix[d]![h]! += count;
    }
  }

  estimate(item: string): number {
    let minFreq = Infinity;
    for (let d = 0; d < this.depth; d++) {
      const h = fnv1a(item, 0x811c9dc5 + d * 0x9e3779b9) % this.width;
      minFreq = Math.min(minFreq, this.matrix[d]![h]!);
    }
    return minFreq;
  }
}

/**
 * LRU Cache with O(1) get and put using Map + Doubly Linked List sentinels.
 */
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
      const lru = this.tail.prev!;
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

/**
 * Consistent Hash Ring with Virtual Nodes.
 */
export class ConsistentHashRing {
  private readonly vnodesPerNode: number;
  private readonly ring: { hash: number; node: string }[] = [];
  private readonly nodes = new Set<string>();

  constructor(vnodesPerNode = 50) {
    this.vnodesPerNode = vnodesPerNode;
  }

  addNode(node: string): void {
    if (this.nodes.has(node)) return;
    this.nodes.add(node);

    for (let i = 0; i < this.vnodesPerNode; i++) {
      const vnodeKey = `${node}#vn${i}`;
      const hash = fnv1a(vnodeKey);
      this.ring.push({ hash, node });
    }
    this.ring.sort((a, b) => a.hash - b.hash);
  }

  removeNode(node: string): void {
    if (!this.nodes.has(node)) return;
    this.nodes.delete(node);
    const updated = this.ring.filter((entry) => entry.node !== node);
    this.ring.length = 0;
    this.ring.push(...updated);
  }

  getNode(key: string): string | null {
    if (this.ring.length === 0) return null;
    const hash = fnv1a(key);

    let lo = 0;
    let hi = this.ring.length;
    while (lo < hi) {
      const mid = lo + ((hi - lo) >>> 1);
      if (this.ring[mid]!.hash >= hash) {
        hi = mid;
      } else {
        lo = mid + 1;
      }
    }

    // Wrap around to the start of the ring if past the end
    const targetIdx = lo === this.ring.length ? 0 : lo;
    return this.ring[targetIdx]!.node;
  }
}

/**
 * Jump Consistent Hash (Lamping & Veach, Google 2014).
 * Time: O(ln k), Space: O(1).
 */
export function jumpConsistentHash(key: bigint, numBuckets: number): number {
  let b = -1n;
  let j = 0n;
  while (j < BigInt(numBuckets)) {
    b = j;
    key = (key * 2862933555777941757n + 1n) & 0xffffffffffffffffn;
    j = ((b + 1n) * (1n << 31n)) / ((key >> 33n) + 1n);
  }
  return Number(b);
}

/**
 * Reservoir Sampling: Choose k elements uniformly at random from stream.
 */
export function reservoirSample<T>(stream: T[], k: number, randomFn = Math.random): T[] {
  if (stream.length <= k) return [...stream];
  const reservoir = stream.slice(0, k);

  for (let i = k; i < stream.length; i++) {
    const j = Math.floor(randomFn() * (i + 1));
    if (j < k) {
      reservoir[j] = stream[i]!;
    }
  }
  return reservoir;
}
