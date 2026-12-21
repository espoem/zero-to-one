export interface RecordVersion {
  value: string;
  version: number;
}

export class ReplicaNode {
  readonly id: number;
  storage = new Map<string, RecordVersion>();

  constructor(id: number) {
    this.id = id;
  }

  write(key: string, value: string, version: number): boolean {
    const existing = this.storage.get(key);
    if (!existing || version >= existing.version) {
      this.storage.set(key, { value, version });
      return true;
    }
    return false;
  }

  read(key: string): RecordVersion | null {
    return this.storage.get(key) ?? null;
  }
}

export class QuorumCluster {
  readonly nodes: ReplicaNode[];
  readonly n: number;

  constructor(n = 5) {
    this.n = n;
    this.nodes = Array.from({ length: n }, (_, i) => new ReplicaNode(i));
  }

  writeQuorum(
    key: string,
    value: string,
    version: number,
    w: number,
    targetNodes?: number[],
  ): boolean {
    const targets = targetNodes ? targetNodes.map((id) => this.nodes[id]!) : this.nodes;
    let acks = 0;

    for (const node of targets) {
      if (node.write(key, value, version)) {
        acks++;
        if (acks >= w) {
          return true; // Quorum satisfied
        }
      }
    }
    return acks >= w;
  }

  readQuorum(
    key: string,
    r: number,
    targetNodes?: number[],
    enableReadRepair = true,
  ): RecordVersion | null {
    const targets = targetNodes ? targetNodes.map((id) => this.nodes[id]!) : this.nodes;
    const responses: { node: ReplicaNode; record: RecordVersion | null }[] = [];

    for (const node of targets) {
      responses.push({ node, record: node.read(key) });
      if (responses.length >= r) break;
    }

    if (responses.length < r) {
      throw new Error(
        `Read quorum failed: only ${responses.length} nodes available, required ${r}`,
      );
    }

    // Determine highest version
    let highest: RecordVersion | null = null;
    for (const resp of responses) {
      if (resp.record !== null) {
        // Seeded bug: return first non-null response instead of highest version
        if (!highest) {
          highest = resp.record;
        }
      }
    }

    // Asynchronous Read Repair for nodes that returned stale versions
    if (enableReadRepair && highest !== null) {
      for (const resp of responses) {
        if (!resp.record || resp.record.version < highest.version) {
          resp.node.write(key, highest.value, highest.version);
        }
      }
    }

    return highest;
  }
}
