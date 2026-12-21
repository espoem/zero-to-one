// Seeded-bug spec: produce omits minInSyncReplicas check, so isrAndEpochTruncationSafe must fail (exit 12).
// Bounds: brokers [b1, b2, b3], minInSyncReplicas 2, values v1|v2, acks '1'|'all', at most 4 steps.
// Unmodeled: >3 brokers, dynamic ISR rejoin, KRaft controller elections, lagging-follower leader election (failover requires an in-sync b2), network partitions, and disk fsync crashes.
// Implementation: architecture/system-design/examples/lib/message-queue-models.ts (ReplicatedPartitionCluster).
import { ReplicatedPartitionCluster } from './mutants/replicated-partition-cluster-bug.ts';

let cluster = new ReplicatedPartitionCluster(['b1', 'b2', 'b3'], 2);
let steps = 0;
let committedAllCount = 0;
let b2InIsr = true;
let b3InIsr = true;
let failedOver = false;
let violation = false;

export const removeFollower = (broker: 'b2' | 'b3') => {
  if (steps >= 4 || failedOver) return;
  cluster.removeFromIsr(broker);
  if (broker === 'b2') b2InIsr = false;
  else b3InIsr = false;
  steps += 1;
};

export const produce = (value: 'v1' | 'v2', acks: '1' | 'all') => {
  if (steps >= 4) return;
  const isrSize = 1 + (b2InIsr ? 1 : 0) + (b3InIsr ? 1 : 0);
  let threw = false;
  try {
    cluster.produce(value, acks);
  } catch {
    threw = true;
    if (!(acks === 'all' && isrSize < 2)) violation = true;
  }
  if (!threw) {
    if (acks === 'all') {
      if (isrSize < 2) violation = true;
      committedAllCount += 1;
    }
  }
  steps += 1;
};

export const failoverAndReconcile = () => {
  if (steps >= 4 || failedOver || !b2InIsr) return;
  const leaderBefore = cluster.replicas.get(cluster.leaderId)!;
  const followerBefore = cluster.replicas.get('b2')!;
  if (followerBefore.entries.length !== leaderBefore.entries.length) return;
  cluster.leaderId = 'b2';
  cluster.leaderEpoch += 1;
  failedOver = true;
  const res = cluster.reconcileReplica('b1', 'leader-epoch');
  if (!res.matchesLeader) violation = true;
  const leaderEntries = cluster.replicas.get('b2')!.entries;
  if (leaderEntries.length < committedAllCount) violation = true;
  steps += 1;
};

// Invariant: [Module 18 §3.3](../../../modules/18-distributed-message-queue.md#33-high-watermark-hwm-vs-kip-101-leader-epoch-truncation)
// acks=all rejects whenever ISR size < min.insync.replicas, committed records survive
// failover to an in-sync broker, and leader-epoch reconciliation matches the new leader.
export const isrAndEpochTruncationSafe = (): boolean => {
  if (violation) return false;
  const leader = cluster.replicas.get(cluster.leaderId)!;
  return leader.entries.length >= committedAllCount;
};
