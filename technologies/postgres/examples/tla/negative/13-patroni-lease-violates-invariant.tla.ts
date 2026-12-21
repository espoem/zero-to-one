// Seeded-bug spec: mutant promotes standby without fencing old primary -> split-brain (exit 12).
// Bounds: 2 nodes ('n1', 'n2'), lease TTL in {0, 1, 2}, at most 4 steps. Unmodeled: 3+ node etcd Raft quorum elections, network message reordering, clock drift, and real STONITH latency.
// Implementation: technologies/postgres/examples/lib/13-replication-quorum.ts (PatroniLeaseCluster).
import { PatroniLeaseClusterBug as PatroniLeaseCluster } from './mutants/13-patroni-lease-bug.ts';

let cluster = new PatroniLeaseCluster();
let steps = 0;

export const renewLease = (node: 'n1' | 'n2') => {
  if (steps >= 4) return;
  if (!cluster.renewLease(node)) return;
  steps += 1;
};

export const partitionPrimary = () => {
  if (steps >= 4) return;
  cluster.partitionPrimary();
  steps += 1;
};

export const tick = () => {
  if (steps >= 4) return;
  cluster.tick();
  steps += 1;
};

export const promoteStandby = (node: 'n1' | 'n2') => {
  if (steps >= 4) return;
  if (!cluster.promoteStandby(node)) return;
  steps += 1;
};

// Invariant: [Module 13 §5](../../../modules/13-high-availability-replication-and-extensions.md#5-automated-high-availability-with-patroni--raft-consensus) — at most one unfenced PRIMARY exists at any point in time (no split-brain).
export const noSplitBrain = (): boolean => !cluster.hasSplitBrain();
