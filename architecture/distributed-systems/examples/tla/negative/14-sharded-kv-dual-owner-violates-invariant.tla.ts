// Seeded failure: mutant omits removing shardId from activeShards on freeze, permitting dual-owner writes.
// Bounds: 2 replica groups (100 owns shard 0 initially, 200 empty); key 'k1'; values 'v1' | 'v2';
// sequential handoff: put -> freezeAndExtractShard -> assignShard -> post-handoff write attempts.
// Unmodeled: Raft log replication inside each group, concurrent cross-shard transactions, and controller failures.
import { ReplicaGroup } from './mutants/14-sharded-kv-no-freeze.ts';

let g100 = new ReplicaGroup(100, [0]);
let g200 = new ReplicaGroup(200, []);
let snapshot = new Map<string, string>();
let phase = 0;
let g100AcceptedAfterFreeze = false;

export function writeSource(val: 'v1' | 'v2'): void {
  if (phase !== 0) return;
  g100.put(0, 'k1', val);
  phase = 1;
}

export function freezeSource(): void {
  if (phase !== 1) return;
  snapshot = g100.freezeAndExtractShard(0);
  phase = 2;
}

export function staleWriteSource(val: 'v1' | 'v2'): void {
  if (phase < 2) return;
  if (g100.put(0, 'k1', val)) {
    g100AcceptedAfterFreeze = true;
  }
}

export function activateTarget(): void {
  if (phase !== 2) return;
  g200.assignShard(0, snapshot);
  phase = 3;
}

// Invariant: [Module 14 §3](../../../modules/14-distributed-systems-in-practice-and-capstone.md#3-capstone-architecture-sharded-key-value-store-on-multi-raft)
// Once Group 100 freezes shard 0 for handoff, it never accepts subsequent writes for shard 0, and
// Group 200 serves the transferred value with zero lost updates once activated.
export function singleOwnerAfterFreeze(): boolean {
  if (g100AcceptedAfterFreeze) return false;
  if (phase === 3) {
    return g100.get(0, 'k1') === null && g200.get(0, 'k1') !== null;
  }
  return true;
}
