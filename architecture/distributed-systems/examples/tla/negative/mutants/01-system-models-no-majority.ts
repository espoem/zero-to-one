/**
 * Two Generals Problem simulation demonstrating that consensus over an
 * unreliable channel requires infinite acknowledgments.
 */
export function simulateTwoGenerals(
  maxRounds: number,
  packetDropRate: number,
  randomFn = Math.random,
): { agreed: boolean; roundsUsed: number; totalAcks: number } {
  let g1Confirmed = false;
  let g2Confirmed = false;
  let rounds = 0;
  let totalAcks = 0;

  for (let r = 1; r <= maxRounds; r++) {
    rounds = r;
    // G1 sends proposal
    if (randomFn() >= packetDropRate) {
      // G2 receives, sends ACK
      totalAcks++;
      if (randomFn() >= packetDropRate) {
        // G1 receives ACK
        g1Confirmed = true;
        // G1 must ACK the ACK so G2 knows G1 knows
        if (randomFn() >= packetDropRate) {
          g2Confirmed = true;
          break; // Both have common knowledge of degree 2
        }
      }
    }
  }

  return { agreed: g1Confirmed && g2Confirmed, roundsUsed: rounds, totalAcks };
}

/**
 * Gilbert-Lynch CAP Trade-off simulation:
 * When network partition occurs:
 * - CP Mode: Rejects writes on minority partitions to preserve linearizability.
 * - AP Mode: Accepts writes on all partitions, violating linearizability.
 */
export class PartitionedKVStore {
  private readonly nodes: Map<string, { val: number; partition: number }> = new Map();

  constructor(nodeIds: string[]) {
    for (const id of nodeIds) {
      this.nodes.set(id, { val: 0, partition: 1 });
    }
  }

  setPartition(nodeId: string, partitionId: number): void {
    const node = this.nodes.get(nodeId);
    if (node) node.partition = partitionId;
  }

  writeCP(nodeId: string, val: number): boolean {
    const node = this.nodes.get(nodeId);
    if (!node) return false;

    // Count nodes in this partition
    let countInPartition = 0;
    for (const n of this.nodes.values()) {
      if (n.partition === node.partition) countInPartition++;
    }

    // Mutant bug: omits majority check, allowing minority partitions to accept CP writes.
    if (countInPartition >= 1) {
      // Majority partition: update all in partition
      for (const n of this.nodes.values()) {
        if (n.partition === node.partition) n.val = val;
      }
      return true;
    }
    // Minority partition: reject write to preserve consistency!
    return false;
  }

  writeAP(nodeId: string, val: number): boolean {
    const node = this.nodes.get(nodeId);
    if (!node) return false;
    // AP: Accept write regardless of partition
    for (const n of this.nodes.values()) {
      if (n.partition === node.partition) n.val = val;
    }
    return true; // Always available!
  }

  read(nodeId: string): number {
    return this.nodes.get(nodeId)?.val ?? 0;
  }
}
