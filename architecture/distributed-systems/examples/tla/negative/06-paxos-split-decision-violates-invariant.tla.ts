// Seeded failure: mutant omits accepted value in Phase 1b Promise, allowing proposal 2 to overwrite chosen 'A' with 'B'.
// Bounds: 3 acceptors (0, 1, 2); proposal 1 proposes 'A' on quorum {0,1} | {0,2} | {1,2};
// proposal 2 prepares and accepts on any majority quorum adopting maxVal ?? 'B'.
// Unmodeled: dueling-proposer livelock, message reordering between acceptors, and multi-decree logs.
import { PaxosCluster } from './mutants/06-paxos-ignore-promise-val.ts';

let cluster = new PaxosCluster(3);
let p1Chosen = false;
let chosenVal: string | null = null;
let p2Done = false;
let p2Val: string | null = null;

function maj(q: 0 | 1 | 2): number[] {
  if (q === 0) return [0, 1];
  if (q === 1) return [0, 2];
  return [1, 2];
}

export function runProposal1(q: 0 | 1 | 2): void {
  if (p1Chosen) return;
  const quorum = maj(q);
  const prep = cluster.prepare(1, quorum);
  if (prep.ok && cluster.accept(1, 'A', quorum)) {
    p1Chosen = true;
    chosenVal = 'A';
  }
}

export function runProposal2(q: 0 | 1 | 2): void {
  if (!p1Chosen || p2Done) return;
  const quorum = maj(q);
  const prep = cluster.prepare(2, quorum);
  if (prep.ok) {
    const val = prep.maxVal ?? 'B';
    if (cluster.accept(2, val, quorum)) {
      p2Val = val;
      p2Done = true;
    }
  }
}

// Invariant: [Module 06 §2](../../../modules/06-consensus-foundations-and-paxos.md#2-single-decree-paxos-protocol-mechanics)
// Once proposal 1 achieves a majority accept for 'A', any higher-numbered proposal 2 preparing on
// any majority quorum must discover and adopt 'A', preserving Agreement.
export function chosenValuePreserved(): boolean {
  return !p2Done || p2Val === chosenVal;
}
