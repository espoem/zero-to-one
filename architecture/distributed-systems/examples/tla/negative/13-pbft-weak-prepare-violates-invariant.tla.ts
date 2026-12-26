// Seeded-bug spec: a node is prepared after f prepares instead of 2f (exit 12).
// Bounds: N = 4 nodes (f = 1); replica 1 in view 0, where node 0 is the primary; two digests; each node votes at most once in each phase, in any order and also before the pre-prepare; commits of the right digest only.
// Unmodeled: cryptographic signature verification, view-change protocol, and checkpoint GC.
import { PbftNode } from './mutants/13-byzantine-pbft-weak-quorum.ts';

type Digest = 'd1' | 'd2';

let node = new PbftNode(1, 4);
let accepted: Digest | 'none' = 'none';
let prepares: (Digest | 'none')[] = ['none', 'none', 'none', 'none'];
let commits: boolean[] = [false, false, false, false];

export function deliverPrePrepare(digest: Digest): void {
  const taken = node.handlePrePrepare(0, 1, digest);
  if (accepted === 'none' && taken) accepted = digest;
}

export function deliverPrepare(from: 0 | 1 | 2 | 3, digest: Digest): void {
  if (prepares[from] !== 'none') return;
  node.handlePrepare(from, digest);
  prepares[from] = digest;
}

export function deliverCommit(from: 0 | 1 | 2 | 3): void {
  if (commits[from]) return;
  node.handleCommit(from, 'd1');
  commits[from] = true;
}

// Invariant: [Module 13 §3](../../../modules/13-byzantine-fault-tolerance-and-open-systems.md#3-practical-byzantine-fault-tolerance-pbft)
// For N = 4 (f = 1), a node is prepared exactly when it has the pre-prepare and 2f (2) matching prepares
// of backups, and committed exactly when it is prepared and has 2f + 1 (3) matching commits.
export function pbftQuorumThresholds(): boolean {
  const backups = prepares.filter((vote, from) => from !== 0 && vote === accepted).length;
  const prepared = accepted !== 'none' && backups >= 2;
  const committed = prepared && accepted === 'd1' && commits.filter(Boolean).length >= 3;
  return node.prepared === prepared && node.committed === committed;
}
