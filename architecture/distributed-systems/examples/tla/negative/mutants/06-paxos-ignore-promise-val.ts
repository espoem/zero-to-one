/**
 * Paxos Acceptor state.
 */
export interface AcceptorState {
  promisedNum: number;
  acceptedNum: number;
  acceptedVal: string | null;
}

export class PaxosCluster {
  readonly acceptors: AcceptorState[];

  constructor(count = 3) {
    this.acceptors = Array.from({ length: count }, () => ({
      promisedNum: 0,
      acceptedNum: 0,
      acceptedVal: null,
    }));
  }

  // Phase 1: Prepare
  prepare(
    proposalNum: number,
    acceptorIndices: number[],
  ): { ok: boolean; maxVal: string | null; maxNum: number } {
    let promises = 0;
    let maxVal: string | null = null;
    let maxNum = 0;

    for (const idx of acceptorIndices) {
      const a = this.acceptors[idx]!;
      if (proposalNum > a.promisedNum) {
        a.promisedNum = proposalNum;
        promises++;
        // Mutant bug: omits returning previously accepted value in Phase 1b Promise.
        void maxNum;
        void maxVal;
      }
    }

    const quorum = Math.floor(this.acceptors.length / 2) + 1;
    return { ok: promises >= quorum, maxVal, maxNum };
  }

  // Phase 2: Accept
  accept(proposalNum: number, val: string, acceptorIndices: number[]): boolean {
    let accepted = 0;
    for (const idx of acceptorIndices) {
      const a = this.acceptors[idx]!;
      if (proposalNum >= a.promisedNum) {
        a.promisedNum = proposalNum;
        a.acceptedNum = proposalNum;
        a.acceptedVal = val;
        accepted++;
      }
    }
    const quorum = Math.floor(this.acceptors.length / 2) + 1;
    return accepted >= quorum;
  }
}

/**
 * Flexible Paxos Quorum validator.
 * Checks whether Phase 1 quorum set and Phase 2 quorum set intersect.
 */
export function validateFlexibleQuorums(q1: Set<number>, q2: Set<number>): boolean {
  for (const node of q1) {
    if (q2.has(node)) return true; // Overlap!
  }
  return false;
}
