// Seeded bug for the TLA-ts invariant check: removeNode forgets the membership but keeps the virtual nodes, so keys route to a departed node.
// Copied from ../../../lib/13-probabilistic-and-caches.ts; only the marked defect differs.
export function fnv1a(str: string, seed = 0x811c9dc5): number {
  let hash = seed;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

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
    const updated = this.ring.slice();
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
