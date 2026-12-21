// Seeded failure: mutant sets prepared after f prepares instead of 2f prepares.
// Bounds: N = 4 nodes (f = 1); node IDs in {0, 1, 2, 3}; digest 'd1' vs forged 'bad';
// at most 4 prepare/commit deliveries to replica 1.
// Unmodeled: cryptographic signature verification, view-change protocol, and checkpoint GC.
import { PbftNode } from './mutants/13-byzantine-pbft-weak-quorum.ts';

let node = new PbftNode(1, 4);
let distinctPrepares: number[] = [];
let distinctCommits: number[] = [];
let steps = 0;

export function deliverPrepare(from: 0 | 1 | 2 | 3, digest: 'd1' | 'bad'): void {
  if (steps >= 4) return;
  node.handlePrepare(from, digest, 'd1');
  if (digest === 'd1' && !distinctPrepares.includes(from)) {
    distinctPrepares = [...distinctPrepares, from];
  }
  steps += 1;
}

export function deliverCommit(from: 0 | 1 | 2 | 3, digest: 'd1' | 'bad'): void {
  if (steps >= 4) return;
  node.handleCommit(from, digest, 'd1');
  if (digest === 'd1' && !distinctCommits.includes(from)) {
    distinctCommits = [...distinctCommits, from];
  }
  steps += 1;
}

// Invariant: [Module 13 §3](../../../modules/13-byzantine-fault-tolerance-and-open-systems.md#3-practical-byzantine-fault-tolerance-pbft)
// For N = 4 (f = 1), PBFT marks prepared only after >= 2f (2) matching distinct prepares and
// committed only after >= 2f + 1 (3) matching distinct commits.
export function pbftQuorumThresholds(): boolean {
  const prepOk = node.prepared === distinctPrepares.length >= 2 * node.f;
  const commitOk = node.committed === distinctCommits.length >= 2 * node.f + 1;
  return prepOk && commitOk;
}
