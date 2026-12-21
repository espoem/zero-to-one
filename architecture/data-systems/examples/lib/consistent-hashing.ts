export class ConsistentHashRing {
  readonly vnodes: number;
  private ring: { hash: number; node: string }[] = [];

  constructor(vnodes = 50) {
    this.vnodes = vnodes;
  }

  // FNV-1a 32-bit hash with Murmur3 avalanche mixing
  hash(str: string): number {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    h ^= h >>> 16;
    h = Math.imul(h, 0x85ebca6b);
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35);
    h ^= h >>> 16;
    return h >>> 0; // Unsigned 32-bit integer
  }

  addNode(node: string): void {
    for (let i = 0; i < this.vnodes; i++) {
      const vnodeKey = `${node}#vn${i}`;
      const hash = this.hash(vnodeKey);
      this.ring.push({ hash, node });
    }
    this.ring.sort((a, b) => a.hash - b.hash);
  }

  removeNode(node: string): void {
    this.ring = this.ring.filter((item) => item.node !== node);
  }

  getNode(key: string): string {
    if (this.ring.length === 0) {
      throw new Error('Ring is empty');
    }

    const keyHash = this.hash(key);

    // Binary search for first node with hash >= keyHash
    let left = 0;
    let right = this.ring.length - 1;
    let resultIdx = 0;

    if (keyHash > this.ring[right]!.hash) {
      // Wrap around to start of ring
      return this.ring[0]!.node;
    }

    while (left <= right) {
      const mid = (left + right) >> 1;
      if (this.ring[mid]!.hash >= keyHash) {
        resultIdx = mid;
        right = mid - 1; // Try to find smaller valid index
      } else {
        left = mid + 1;
      }
    }

    return this.ring[resultIdx]!.node;
  }
}
