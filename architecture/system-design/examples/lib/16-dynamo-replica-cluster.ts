// Dependency-free core extracted from kv-store-models.ts so tla-ts can load it without node:crypto.
export interface VersionedEntry {
  value: string;
  version: number;
}

interface HintedWrite {
  targetNode: string;
  key: string;
  entry: VersionedEntry;
}

/**
 * Deterministic Dynamo-style ring cluster with N=3 home preference list plus standby node,
 * supporting strict quorum writes/reads, partial-write failure modeling, sloppy quorum
 * with hinted handoff, and optional synchronous read repair.
 */
export class DynamoReplicaCluster {
  private readonly homeReplicas: readonly string[];
  private readonly standbyNodes: readonly string[];
  private readonly online = new Set<string>();
  private readonly store = new Map<string, Map<string, VersionedEntry>>();
  private readonly hints = new Map<string, HintedWrite[]>();

  constructor(homeReplicas: readonly string[], standbyNodes: readonly string[]) {
    this.homeReplicas = homeReplicas;
    this.standbyNodes = standbyNodes;
    for (const node of [...homeReplicas, ...standbyNodes]) {
      this.online.add(node);
      this.store.set(node, new Map());
      this.hints.set(node, []);
    }
  }

  setNodeOnline(nodeId: string, isOnline: boolean): void {
    if (isOnline) {
      this.online.add(nodeId);
    } else {
      this.online.delete(nodeId);
    }
  }

  write(options: { key: string; value: string; version: number; w: number; sloppy: boolean }): {
    ok: boolean;
    ackedNodes: string[];
    hintedFor: string[];
  } {
    const { key, value, version, w, sloppy } = options;
    const entry: VersionedEntry = { value, version };
    const ackedNodes: string[] = [];
    const hintedFor: string[] = [];
    const downHomeNodes: string[] = [];

    for (const node of this.homeReplicas) {
      if (this.online.has(node)) {
        this.applyToNode(node, key, entry);
        ackedNodes.push(node);
      } else {
        downHomeNodes.push(node);
      }
    }

    if (sloppy && ackedNodes.length < w) {
      for (const standby of this.standbyNodes) {
        if (ackedNodes.length >= w || downHomeNodes.length === 0) break;
        if (!this.online.has(standby)) continue;
        const targetNode = downHomeNodes.shift();
        if (!targetNode) break;
        // Hints live in standby's separate hint queue (not served to home-preference reads until replayHints)
        this.hints.get(standby)?.push({ targetNode, key, entry });
        ackedNodes.push(standby);
        hintedFor.push(targetNode);
      }
    }

    return { ok: ackedNodes.length >= w, ackedNodes, hintedFor };
  }

  read(options: {
    key: string;
    r: number;
    syncReadRepair: boolean;
    targetNodes?: readonly string[];
  }): {
    ok: boolean;
    entry: VersionedEntry | undefined;
    respondedNodes: string[];
    repairedNodes: string[];
  } {
    const { key, r, syncReadRepair, targetNodes } = options;
    const candidates = targetNodes ?? this.homeReplicas;
    const responded: Array<{ node: string; entry: VersionedEntry | undefined }> = [];

    for (const node of candidates) {
      if (responded.length >= r) break;
      if (!this.online.has(node)) continue;
      responded.push({ node, entry: this.store.get(node)?.get(key) });
    }

    if (responded.length < r) {
      return {
        ok: false,
        entry: undefined,
        respondedNodes: responded.map((x) => x.node),
        repairedNodes: [],
      };
    }

    let latest: VersionedEntry | undefined;
    for (const item of responded) {
      if (item.entry && (!latest || item.entry.version > latest.version)) {
        latest = item.entry;
      }
    }

    const repairedNodes: string[] = [];
    if (syncReadRepair && latest) {
      for (const item of responded) {
        if (!item.entry || item.entry.version < latest.version) {
          this.applyToNode(item.node, key, latest);
          repairedNodes.push(item.node);
        }
      }
    }

    return {
      ok: true,
      entry: latest,
      respondedNodes: responded.map((x) => x.node),
      repairedNodes,
    };
  }

  replayHints(): number {
    let replayed = 0;
    for (const [standby, queue] of this.hints.entries()) {
      if (!this.online.has(standby)) continue;
      const remaining: HintedWrite[] = [];
      for (const hint of queue) {
        if (this.online.has(hint.targetNode)) {
          this.applyToNode(hint.targetNode, hint.key, hint.entry);
          replayed++;
        } else {
          remaining.push(hint);
        }
      }
      this.hints.set(standby, remaining);
    }
    return replayed;
  }

  private applyToNode(nodeId: string, key: string, incoming: VersionedEntry): void {
    const map = this.store.get(nodeId);
    if (!map) return;
    const prev = map.get(key);
    if (!prev || incoming.version >= prev.version) {
      map.set(key, incoming);
    }
  }
}
