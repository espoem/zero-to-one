// Seeded-bug spec: a prepare of the faulty primary counts, so two replicas prepare different digests (exit 12).
// Bounds: N = 4 (f = 1), one slot in view 0; the primary 0 is faulty and sends each replica any of two digests, as a pre-prepare and as a prepare; the honest replicas 1, 2 and 3 vote for the digest that they accepted; the certificates of replicas 1 and 2 are checked.
// Unmodeled: signatures (nobody can vote for another node), the commit phase, view changes, and the certificate of replica 3, which is symmetric.
import { PbftNode } from './mutants/13-byzantine-pbft-primary-vote.ts';

type Digest = 'd1' | 'd2';

let replicas = [new PbftNode(1, 4), new PbftNode(2, 4)];
let accepted: (Digest | 'none')[] = ['none', 'none', 'none'];

/** The faulty primary may tell each replica another digest. */
export function prePrepare(to: 1 | 2 | 3, digest: Digest): void {
  if (accepted[to - 1] !== 'none') return;
  accepted[to - 1] = digest;
  if (to === 3) return;
  const replica = replicas[to - 1]!;
  replica.handlePrePrepare(0, 1, digest);
  replica.handlePrepare(to, digest);
}

/** The faulty primary also sends prepares, which an honest primary never does. */
export function prepareFromPrimary(to: 1 | 2, digest: Digest): void {
  replicas[to - 1]!.handlePrepare(0, digest);
}

/** An honest replica sends the same prepare to everybody. The network may delay or lose it. */
export function deliverPrepare(from: 1 | 2 | 3, to: 1 | 2): void {
  const digest = accepted[from - 1]!;
  if (from === to || digest === 'none') return;
  replicas[to - 1]!.handlePrepare(from, digest);
}

// Invariant: [Module 13 §3](../../../modules/13-byzantine-fault-tolerance-and-open-systems.md#3-practical-byzantine-fault-tolerance-pbft)
// Two honest replicas are never prepared for different digests in the same slot.
export function preparedReplicasAgree(): boolean {
  return !replicas.every((replica) => replica.prepared) || accepted[0] === accepted[1];
}
