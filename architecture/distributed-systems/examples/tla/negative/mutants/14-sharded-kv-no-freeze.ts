/**
 * Shard Configuration mapping shard ID -> Replica Group ID.
 */
export interface ShardConfig {
  configNum: number;
  shards: number[]; // Index: shardId, Value: groupId
  groups: Map<number, string[]>; // groupId -> server addresses
}

/**
 * Shard Controller maintaining cluster configuration versions.
 */
export class ShardController {
  private configNum = 1;
  private readonly shardToGroup: number[];

  constructor(numShards = 10) {
    // Initially all shards belong to group 100
    this.shardToGroup = new Array<number>(numShards).fill(100);
  }

  getGroupForShard(shardId: number): number {
    return this.shardToGroup[shardId] ?? 100;
  }

  // Rebalance: move shard to target group
  reassignShard(shardId: number, targetGroupId: number): number {
    this.shardToGroup[shardId] = targetGroupId;
    this.configNum++;
    return this.configNum;
  }
}

/**
 * Replica Group acting as a localized Raft state machine partition.
 */
export class ReplicaGroup {
  readonly groupId: number;
  private readonly store = new Map<string, string>();
  private readonly activeShards = new Set<number>();

  constructor(groupId: number, initialShards: number[]) {
    this.groupId = groupId;
    for (const s of initialShards) this.activeShards.add(s);
  }

  assignShard(shardId: number, snapshotData: Map<string, string>): void {
    this.activeShards.add(shardId);
    for (const [k, v] of snapshotData.entries()) {
      this.store.set(k, v);
    }
  }

  freezeAndExtractShard(shardId: number): Map<string, string> {
    if (!this.activeShards.has(shardId)) {
      throw new Error(`Group ${this.groupId} does not own shard ${shardId}`);
    }
    // Mutant bug: omits deleting shardId from activeShards, leaving source writable during handoff.
    void shardId;

    const snapshot = new Map<string, string>();
    for (const [k, v] of this.store.entries()) {
      snapshot.set(k, v);
    }
    return snapshot;
  }

  put(shardId: number, key: string, value: string): boolean {
    if (!this.activeShards.has(shardId)) return false; // Wrong group!
    this.store.set(key, value);
    return true;
  }

  get(shardId: number, key: string): string | null {
    if (!this.activeShards.has(shardId)) return null;
    return this.store.get(key) ?? null;
  }
}
