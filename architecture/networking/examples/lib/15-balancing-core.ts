export interface WeightedBackend {
  id: string;
  weight: number;
}

/**
 * Stateless cyclic Round Robin balancer.
 */
export class RoundRobinBalancer {
  private readonly backends: readonly string[];
  private cursor = 0;

  constructor(backends: readonly string[]) {
    if (backends.length === 0) throw new Error('RoundRobinBalancer requires at least one backend');
    this.backends = [...backends];
  }

  next(): string {
    const selected = this.backends[this.cursor % this.backends.length]!;
    this.cursor = (this.cursor + 1) % this.backends.length;
    return selected;
  }
}

/**
 * Nginx Smooth Weighted Round Robin (ngx_http_upstream_module).
 * Guarantees exact w_i / sum(w) share per cycle without block bursts.
 */
export class SmoothWeightedRoundRobinBalancer {
  private readonly nodes: { id: string; weight: number; currentWeight: number }[];
  private readonly totalWeight: number;

  constructor(backends: readonly WeightedBackend[]) {
    if (backends.length === 0) {
      throw new Error('SmoothWeightedRoundRobinBalancer requires at least one backend');
    }
    let total = 0;
    this.nodes = backends.map((b) => {
      if (b.weight <= 0) throw new Error(`Invalid weight for ${b.id}: ${b.weight}`);
      total += b.weight;
      return { id: b.id, weight: b.weight, currentWeight: 0 };
    });
    this.totalWeight = total;
  }

  next(): string {
    let best = this.nodes[0]!;
    for (const node of this.nodes) {
      node.currentWeight += node.weight;
      if (node.currentWeight > best.currentWeight) {
        best = node;
      }
    }
    best.currentWeight -= this.totalWeight;
    return best.id;
  }

  snapshotCurrentWeights(): number[] {
    return this.nodes.map((n) => n.currentWeight);
  }
}

/**
 * Weighted Least Connections balancer: selects argmin(active / weight).
 */
export class LeastConnectionsBalancer {
  private readonly nodes: { id: string; weight: number; active: number }[];

  constructor(backends: readonly WeightedBackend[]) {
    if (backends.length === 0) {
      throw new Error('LeastConnectionsBalancer requires at least one backend');
    }
    this.nodes = backends.map((b) => {
      if (b.weight <= 0) throw new Error(`Invalid weight for ${b.id}: ${b.weight}`);
      return { id: b.id, weight: b.weight, active: 0 };
    });
  }

  acquire(): string {
    let best = this.nodes[0]!;
    let bestScore = best.active / best.weight;
    for (let i = 1; i < this.nodes.length; i++) {
      const candidate = this.nodes[i]!;
      const score = candidate.active / candidate.weight;
      if (score < bestScore) {
        best = candidate;
        bestScore = score;
      }
    }
    best.active++;
    return best.id;
  }

  release(id: string): void {
    const node = this.nodes.find((n) => n.id === id);
    if (!node) throw new Error(`Unknown backend: ${id}`);
    if (node.active > 0) node.active--;
  }
}

/**
 * Deterministic Mulberry32 PRNG for reproducible P2C simulations.
 */
function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Least Response Time using EWMA latency + Power of Two Random Choices (P2C).
 * Score(i) = ewmaMs_i * (active_i + 1) / weight_i.
 */
export class LeastResponseTimeP2CBalancer {
  private readonly nodes: { id: string; weight: number; active: number; ewmaMs: number }[];
  private readonly alpha: number;
  private readonly rng: () => number;

  constructor(
    backends: readonly WeightedBackend[],
    options: { alpha?: number; initialEwmaMs?: number; seed?: number } = {},
  ) {
    if (backends.length === 0) {
      throw new Error('LeastResponseTimeP2CBalancer requires at least one backend');
    }
    const alpha = options.alpha ?? 0.25;
    if (alpha <= 0 || alpha >= 1) throw new Error(`alpha must be in (0, 1), got ${alpha}`);
    const initialEwmaMs = options.initialEwmaMs ?? 5;
    this.alpha = alpha;
    this.rng = createSeededRng(options.seed ?? 0x51a7_2026);
    this.nodes = backends.map((b) => {
      if (b.weight <= 0) throw new Error(`Invalid weight for ${b.id}: ${b.weight}`);
      return { id: b.id, weight: b.weight, active: 0, ewmaMs: initialEwmaMs };
    });
  }

  private score(node: { weight: number; active: number; ewmaMs: number }): number {
    return (node.ewmaMs * (node.active + 1)) / node.weight;
  }

  acquire(): string {
    if (this.nodes.length === 1) {
      const only = this.nodes[0]!;
      only.active++;
      return only.id;
    }
    const i = Math.floor(this.rng() * this.nodes.length);
    let j = Math.floor(this.rng() * (this.nodes.length - 1));
    if (j >= i) j++;

    const a = this.nodes[i]!;
    const b = this.nodes[j]!;
    const chosen = this.score(a) <= this.score(b) ? a : b;
    chosen.active++;
    return chosen.id;
  }

  release(id: string, observedLatencyMs: number): void {
    const node = this.nodes.find((n) => n.id === id);
    if (!node) throw new Error(`Unknown backend: ${id}`);
    if (node.active > 0) node.active--;
    node.ewmaMs = (1 - this.alpha) * node.ewmaMs + this.alpha * observedLatencyMs;
  }

  getEwma(id: string): number {
    const node = this.nodes.find((n) => n.id === id);
    if (!node) throw new Error(`Unknown backend: ${id}`);
    return node.ewmaMs;
  }
}
