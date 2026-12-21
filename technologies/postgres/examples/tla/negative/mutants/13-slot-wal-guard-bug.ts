// Seeded bug: inactive slot is not invalidated at max_slot_wal_keep_size, exhausting disk.
export interface StandbyAck {
  name: string;
  flushLsn: number;
}

/**
 * Evaluates PostgreSQL `ANY K (s1, s2, ...)` synchronous quorum commit.
 */
export function quorumSatisfied(
  commitLsn: number,
  requiredQuorum: number,
  standbys: readonly StandbyAck[],
): boolean {
  if (requiredQuorum <= 0) return true;
  let acks = 0;
  for (const s of standbys) {
    if (s.flushLsn >= commitLsn) acks += 1;
  }
  return acks >= requiredQuorum;
}

/**
 * Models primary WAL retention guarded by `max_slot_wal_keep_size`.
 * When an inactive slot exceeds the limit, PostgreSQL invalidates the slot
 * instead of letting `pg_wal` exhaust disk capacity.
 */
export class ReplicationSlotGuardBug {
  readonly maxKeepWal: number;
  slotActive = true;
  slotInvalidated = false;
  slotRetainedWal = 0;
  diskExhausted = false;

  constructor(maxKeepWal: number) {
    this.maxKeepWal = maxKeepWal;
  }

  disconnect(): void {
    this.slotActive = false;
  }

  reconnect(): void {
    if (!this.slotInvalidated) {
      this.slotActive = true;
      this.slotRetainedWal = 0;
    }
  }

  generateWal(amount: number): void {
    if (this.slotInvalidated || this.slotActive) {
      // Active replicas consume WAL; invalidated slots stop pinning WAL.
      return;
    }
    this.slotRetainedWal += amount;
    if (this.slotRetainedWal > this.maxKeepWal) {
      // Seeded bug: max_slot_wal_keep_size no longer invalidates the inactive slot.
      this.diskExhausted = true;
    }
  }
}

export type NodeRole = 'PRIMARY' | 'STANDBY' | 'FENCED';

/**
 * Models a 2-node Patroni + Raft DCS lease protocol guaranteeing at most one
 * unfenced PRIMARY node accepts writes at any point in time.
 */
export class PatroniLeaseCluster {
  node1: NodeRole = 'PRIMARY';
  node2: NodeRole = 'STANDBY';
  leaseOwner: 'n1' | 'n2' | null = 'n1';
  leaseTtl = 2;
  partitioned = false;

  renewLease(node: 'n1' | 'n2'): boolean {
    if (node === 'n1' && this.partitioned) return false;
    if (this.leaseOwner !== node) return false;
    this.leaseTtl = 2;
    return true;
  }

  partitionPrimary(): void {
    this.partitioned = true;
  }

  tick(): void {
    if (this.leaseTtl > 0) {
      this.leaseTtl -= 1;
    }
    if (this.leaseTtl === 0) {
      // Expired lease triggers demotion/fencing of the lease holder before reelection.
      if (this.leaseOwner === 'n1') this.node1 = 'FENCED';
      if (this.leaseOwner === 'n2') this.node2 = 'FENCED';
      this.leaseOwner = null;
    }
  }

  promoteStandby(node: 'n1' | 'n2'): boolean {
    if (this.leaseOwner !== null) return false;
    if (node === 'n1' && (this.partitioned || this.node2 === 'PRIMARY')) return false;
    if (node === 'n2' && this.node1 === 'PRIMARY') return false;
    if (node === 'n1') this.node1 = 'PRIMARY';
    else this.node2 = 'PRIMARY';
    this.leaseOwner = node;
    this.leaseTtl = 2;
    return true;
  }

  hasSplitBrain(): boolean {
    return this.node1 === 'PRIMARY' && this.node2 === 'PRIMARY';
  }
}
