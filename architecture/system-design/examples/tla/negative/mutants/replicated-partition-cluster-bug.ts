// Faithful copy of ReplicatedPartitionCluster from architecture/system-design/examples/lib/message-queue-models.ts
// with one seeded bug: produce() drops the minInSyncReplicas enforcement for acks === 'all'.
export class NotEnoughReplicasError extends Error {
  constructor(isrSize: number, minIsr: number) {
    super(`NotEnoughReplicasError: ISR size ${isrSize} < min.insync.replicas ${minIsr}`);
    this.name = 'NotEnoughReplicasError';
  }
}

export interface EpochEntry {
  readonly offset: number;
  readonly epoch: number;
  readonly value: string;
}

export interface ReplicaState {
  readonly brokerId: string;
  entries: EpochEntry[];
  highWatermark: number;
}

export class ReplicatedPartitionCluster {
  readonly minInSyncReplicas: number;
  readonly replicas = new Map<string, ReplicaState>();
  readonly isr = new Set<string>();
  leaderId: string;
  leaderEpoch = 0;

  constructor(brokerIds: readonly string[], minInSyncReplicas: number) {
    const initialLeader = brokerIds[0];
    if (!initialLeader) throw new RangeError('At least one broker is required');
    this.minInSyncReplicas = minInSyncReplicas;
    this.leaderId = initialLeader;
    for (const id of brokerIds) {
      this.replicas.set(id, { brokerId: id, entries: [], highWatermark: 0 });
      this.isr.add(id);
    }
  }

  removeFromIsr(brokerId: string): void {
    if (brokerId === this.leaderId) {
      throw new Error('Cannot remove current leader without electing a new leader first');
    }
    this.isr.delete(brokerId);
  }

  produce(value: string, acks: '1' | 'all'): EpochEntry {
    // Seeded bug: skips checking this.isr.size < this.minInSyncReplicas for acks === 'all'.
    const leader = this.replicas.get(this.leaderId)!;
    const entry: EpochEntry = {
      offset: leader.entries.length,
      epoch: this.leaderEpoch,
      value,
    };
    leader.entries.push(entry);

    if (acks === 'all') {
      for (const id of this.isr) {
        if (id === this.leaderId) continue;
        this.replicas.get(id)!.entries.push(entry);
      }
      const newHwm = leader.entries.length;
      for (const id of this.isr) {
        this.replicas.get(id)!.highWatermark = newHwm;
      }
    }
    return entry;
  }

  reconcileReplica(
    restartedBrokerId: string,
    mode: 'hwm-only' | 'leader-epoch',
  ): { truncatedToOffset: number; matchesLeader: boolean } {
    const follower = this.replicas.get(restartedBrokerId)!;
    const leader = this.replicas.get(this.leaderId)!;

    let truncateTo: number;
    if (mode === 'hwm-only') {
      truncateTo = follower.highWatermark;
    } else {
      truncateTo = 0;
      const followerEpochs = [...new Set(follower.entries.map((e) => e.epoch))].sort(
        (a, b) => b - a,
      );
      for (const epoch of followerEpochs) {
        if (!leader.entries.some((e) => e.epoch === epoch)) continue;
        const firstHigherEpochIdx = leader.entries.findIndex((e) => e.epoch > epoch);
        const leaderEndForEpoch =
          firstHigherEpochIdx === -1 ? leader.entries.length : firstHigherEpochIdx;
        const followerEndForEpoch = follower.entries.findLastIndex((e) => e.epoch === epoch) + 1;
        truncateTo = Math.min(followerEndForEpoch, leaderEndForEpoch);
        break;
      }
    }

    follower.entries = follower.entries.slice(0, truncateTo);
    for (let i = follower.entries.length; i < leader.entries.length; i++) {
      const leaderEntry = leader.entries[i];
      if (leaderEntry) follower.entries.push(leaderEntry);
    }
    follower.highWatermark = leader.highWatermark;

    const matchesLeader =
      follower.entries.length === leader.entries.length &&
      follower.entries.every((e, idx) => {
        const expected = leader.entries[idx];
        return (
          expected !== undefined &&
          e.offset === expected.offset &&
          e.epoch === expected.epoch &&
          e.value === expected.value
        );
      });

    return { truncatedToOffset: truncateTo, matchesLeader };
  }
}
