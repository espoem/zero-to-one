// Faithful copy of RoundRobinClusterLimiter from architecture/system-design/examples/lib/system-design-models.ts
// with one seeded bug: allow() never advances nextIndex, so every request routes to the first node.
import type { RateLimitDecision, RateLimiter } from '../../../lib/system-design-models.ts';

export class RoundRobinClusterLimiter {
  private readonly nodes: RateLimiter[];
  private nextIndex = 0;

  constructor(nodes: RateLimiter[]) {
    if (nodes.length === 0) {
      throw new RangeError('At least one node limiter is required');
    }
    this.nodes = nodes;
  }

  allow(key: string): RateLimitDecision {
    const node = this.nodes[this.nextIndex % this.nodes.length];
    this.nextIndex += 0; // Seeded bug: never advances round-robin cursor.
    if (!node) {
      throw new Error('Unreachable missing node');
    }
    return node.allow(key);
  }
}
