// Faithful copy of hash32 and ConsistentHashRing from architecture/system-design/examples/lib/system-design-models.ts
// with one seeded bug: removeNode() leaves the node in the membership set and ring.

export function hash32(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

interface RingEntry {
  token: number;
  node: string;
}

export class ConsistentHashRing {
  private readonly vnodes: number;
  private readonly nodes = new Set<string>();
  private ring: RingEntry[] = [];

  constructor(vnodes: number, initialNodes: string[] = []) {
    if (vnodes < 1) {
      throw new RangeError('vnodes must be >= 1');
    }
    this.vnodes = vnodes;
    for (const n of initialNodes) {
      this.nodes.add(n);
    }
    this.rebuild();
  }

  addNode(node: string): void {
    if (this.nodes.has(node)) return;
    this.nodes.add(node);
    this.rebuild();
  }

  removeNode(node: string): void {
    if (!this.nodes.has(node)) return; // Seeded bug: removed node stays in membership.
    this.rebuild();
  }

  getNode(key: string): string {
    if (this.ring.length === 0) {
      throw new Error('Hash ring is empty');
    }
    const target = hash32(key);
    let lo = 0;
    let hi = this.ring.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      const entry = this.ring[mid];
      if (entry && entry.token < target) {
        lo = mid + 1;
      } else {
        hi = mid;
      }
    }
    const chosen = this.ring[lo === this.ring.length ? 0 : lo];
    if (!chosen) {
      throw new Error('Hash ring lookup failed');
    }
    return chosen.node;
  }

  private rebuild(): void {
    const entries: RingEntry[] = [];
    for (const node of this.nodes) {
      for (let v = 0; v < this.vnodes; v += 1) {
        entries.push({ token: hash32(`${node}#v${v}`), node });
      }
    }
    entries.sort((a, b) =>
      a.token !== b.token ? a.token - b.token : a.node.localeCompare(b.node),
    );
    this.ring = entries;
  }
}
