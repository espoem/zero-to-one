/**
 * Lamport Logical Clock.
 */
export class LamportClock {
  private time = 0;

  tick(): number {
    this.time++;
    return this.time;
  }

  update(receivedTime: number): number {
    this.time = Math.max(this.time, receivedTime) + 1;
    return this.time;
  }

  getTime(): number {
    return this.time;
  }
}

/**
 * Vector Clock with causal relation comparison.
 */
export type CausalRelation = 'LESS' | 'GREATER' | 'EQUAL' | 'CONCURRENT';

export class VectorClock {
  readonly nodeId: number;
  readonly vector: number[];

  constructor(nodeId: number, numNodes: number) {
    this.nodeId = nodeId;
    this.vector = new Array<number>(numNodes).fill(0);
  }

  tick(): void {
    this.vector[this.nodeId]!++;
  }

  update(received: number[]): void {
    for (let i = 0; i < this.vector.length; i++) {
      this.vector[i] = Math.max(this.vector[i]!, received[i] ?? 0);
    }
    this.vector[this.nodeId]!++;
  }

  static compare(v1: number[], v2: number[]): CausalRelation {
    let hasLess = false;
    let hasGreater = false;

    for (let i = 0; i < v1.length; i++) {
      const a = v1[i] ?? 0;
      const b = v2[i] ?? 0;
      if (a < b) hasLess = true;
      if (a > b) hasGreater = true;
    }

    if (!hasLess && !hasGreater) return 'EQUAL';
    if (hasLess && !hasGreater) return 'LESS'; // v1 -> v2
    if (hasGreater && !hasLess) return 'GREATER'; // v2 -> v1
    return 'CONCURRENT'; // v1 || v2
  }
}

/**
 * Storage-Enforced Fencing Token store.
 */
export class FencedStorage {
  private highestToken = 0;
  private data: string | null = null;

  write(token: number, value: string): { success: boolean; error?: string } {
    if (token < this.highestToken) {
      return {
        success: false,
        error: `Fencing token ${token} expired; highest token seen is ${this.highestToken}`,
      };
    }
    this.highestToken = token;
    this.data = value;
    return { success: true };
  }

  read(): string | null {
    return this.data;
  }
}
