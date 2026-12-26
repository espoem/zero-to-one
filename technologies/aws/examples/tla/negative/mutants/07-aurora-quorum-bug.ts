// Faithful copy of AuroraStorageCluster from technologies/aws/examples/lib/07-aurora-quorum.ts
// with one seeded bug: write quorum requires only 3 acknowledgements.
export interface AuroraLogRecord {
  lsn: number;
  transactionId: string;
  data: string;
}

export interface StorageNode {
  id: number;
  az: 'AZ1' | 'AZ2' | 'AZ3';
  isOnline: boolean;
  records: Map<number, AuroraLogRecord>;
  maxLsn: number;
}

export interface WriteQuorumResult {
  success: boolean;
  lsn: number;
  acks: number;
  requiredQuorum: number;
  respondingNodes: number[];
  failedNodes: number[];
}

export interface ReadQuorumResult {
  success: boolean;
  lsn: number;
  requiredQuorum: number;
  respondingNodes: number[];
  data?: string;
  reconstructedFromLsn: number;
}

export class AuroraStorageCluster {
  public static readonly TOTAL_NODES = 6;
  public static readonly WRITE_QUORUM = 3; // Seeded bug: 3/6 write quorum
  public static readonly READ_QUORUM = 3;

  private nodes: StorageNode[] = [];

  constructor() {
    const azs: Array<'AZ1' | 'AZ2' | 'AZ3'> = ['AZ1', 'AZ1', 'AZ2', 'AZ2', 'AZ3', 'AZ3'];
    for (let i = 0; i < AuroraStorageCluster.TOTAL_NODES; i++) {
      this.nodes.push({
        id: i,
        az: azs[i]!,
        isOnline: true,
        records: new Map(),
        maxLsn: 0,
      });
    }
  }

  public setNodeStatus(nodeId: number, isOnline: boolean): void {
    const node = this.nodes.find((n) => n.id === nodeId);
    if (node) {
      node.isOnline = isOnline;
    }
  }

  public writeRedoLog(record: AuroraLogRecord): WriteQuorumResult {
    const respondingNodes: number[] = [];
    const failedNodes: number[] = [];

    for (const node of this.nodes) {
      if (node.isOnline) {
        node.records.set(record.lsn, { ...record });
        node.maxLsn = Math.max(node.maxLsn, record.lsn);
        respondingNodes.push(node.id);
      } else {
        failedNodes.push(node.id);
      }
    }

    const acks = respondingNodes.length;
    const success = acks >= AuroraStorageCluster.WRITE_QUORUM;

    return {
      success,
      lsn: record.lsn,
      acks,
      requiredQuorum: AuroraStorageCluster.WRITE_QUORUM,
      respondingNodes,
      failedNodes,
    };
  }

  public readRecord(lsn: number): ReadQuorumResult {
    const respondingNodes: number[] = [];
    let bestRecord: AuroraLogRecord | undefined;
    let highestLsn = -1;

    for (const node of this.nodes) {
      if (node.isOnline) {
        respondingNodes.push(node.id);
        const rec = node.records.get(lsn);
        if (rec && node.maxLsn >= highestLsn) {
          highestLsn = node.maxLsn;
          bestRecord = rec;
        }
        if (respondingNodes.length === AuroraStorageCluster.READ_QUORUM) {
          break;
        }
      }
    }

    const success =
      respondingNodes.length >= AuroraStorageCluster.READ_QUORUM && bestRecord !== undefined;

    return {
      success,
      lsn,
      requiredQuorum: AuroraStorageCluster.READ_QUORUM,
      respondingNodes,
      data: bestRecord?.data,
      reconstructedFromLsn: highestLsn,
    };
  }

  public peerGossipRepair(): {
    repairedNodes: number;
    details: Array<{ nodeId: number; recoveredLsns: number[] }>;
  } {
    let highestCommittedLsn = 0;
    const masterMap = new Map<number, AuroraLogRecord>();

    for (const node of this.nodes) {
      if (!node.isOnline) continue; // An offline node cannot answer its peers.
      for (const [lsn, rec] of node.records.entries()) {
        if (!masterMap.has(lsn)) {
          masterMap.set(lsn, rec);
        }
        if (lsn > highestCommittedLsn) {
          highestCommittedLsn = lsn;
        }
      }
    }

    let repairedCount = 0;
    const details: Array<{ nodeId: number; recoveredLsns: number[] }> = [];

    for (const node of this.nodes) {
      if (node.isOnline) {
        const missingLsns: number[] = [];
        for (const [lsn, rec] of masterMap.entries()) {
          if (!node.records.has(lsn)) {
            node.records.set(lsn, { ...rec });
            missingLsns.push(lsn);
          }
        }
        if (missingLsns.length > 0) {
          node.maxLsn = highestCommittedLsn;
          repairedCount++;
          details.push({ nodeId: node.id, recoveredLsns: missingLsns });
        }
      }
    }

    return { repairedNodes: repairedCount, details };
  }

  public getNode(id: number): StorageNode | undefined {
    return this.nodes.find((n) => n.id === id);
  }
}
