// Seeded-bug negative spec: returning the first non-null replica response instead of the highest version breaks quorum freshness (expected exit 12).
// Bounds: 3 replicas (0..2), W=2, R=2 (W + R = 4 > N = 3), single key 'k', versions 1..2, at most 3 steps. Unmodeled: concurrent conflicting writes with equal timestamps, sloppy quorums, hinted handoff, and Merkle tree anti-entropy.
// Implementation: architecture/data-systems/examples/lib/07-replication-quorum.ts (QuorumCluster).
import { QuorumCluster } from './mutants/07-replication-quorum.ts';

let cluster = new QuorumCluster(3);
let latestVersion = 0;
let lastReadVersion = 0;
let steps = 0;

export const writePair = (n1: 0 | 1 | 2, n2: 0 | 1 | 2) => {
  if (steps >= 3 || n1 === n2 || latestVersion >= 2) return;
  const next = latestVersion + 1;
  const ok = cluster.writeQuorum('k', next === 1 ? 'v1' : 'v2', next, 2, [n1, n2]);
  if (ok) {
    latestVersion = next;
    lastReadVersion = 0;
    steps += 1;
  }
};

export const readPair = (n1: 0 | 1 | 2, n2: 0 | 1 | 2) => {
  if (steps >= 3 || n1 === n2 || latestVersion === 0) return;
  const res = cluster.readQuorum('k', 2, [n1, n2], true);
  lastReadVersion = res ? res.version : 0;
  steps += 1;
};

// Invariant: [Module 07 §2](../../../modules/07-replication-mechanics-and-consensus.md#the-strict-quorum-condition) — whenever a strict quorum write (W=2, R=2, N=3) has completed, any strict quorum read observes the latest written version.
export const quorumReadSeesLatestWrite = (): boolean => {
  if (latestVersion === 0 || lastReadVersion === 0) return true;
  return lastReadVersion >= latestVersion;
};
