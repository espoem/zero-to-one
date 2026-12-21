// Faithful copy of ConsistentHashRing from
// technologies/observability/examples/ts/lib/observability-model.ts with one seeded bug:
// getNode omits the wrap-around to the first ring token, returning null whenever the key
// hash is greater than the largest token on the ring.
export class ConsistentHashRing {
  private ring: Map<number, string> = new Map();
  private nodes: string[] = [];

  addNode(node: string): void {
    this.nodes.push(node);
    for (let i = 0; i < 100; i++) {
      const hash = this.hash(`${node}-${i}`);
      this.ring.set(hash, node);
    }
  }

  getNode(key: string): string | null {
    if (this.ring.size === 0) return null;
    const hash = this.hash(key);
    const sortedKeys = Array.from(this.ring.keys()).sort((a, b) => a - b);
    for (const h of sortedKeys) {
      if (hash <= h) {
        return this.ring.get(h)!;
      }
    }
    return null;
  }

  private hash(str: string): number {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      hash = (hash << 5) - hash + str.charCodeAt(i);
      hash |= 0;
    }
    return Math.abs(hash);
  }
}
