/**
 * Byzantine Fault Tolerance mathematical bound verification:
 * Checks whether N nodes can tolerate f Byzantine failures and f crash failures.
 */
export function canTolerateByzantine(N: number, f: number): boolean {
  // Liveness requires acting on N - f responses.
  // Within those N - f responses, at most f could be Byzantine liars.
  // For honest nodes to strictly outvote traitors: (N - 2f) > f => N >= 3f + 1
  const honestRespondents = N - 2 * f;
  return honestRespondents > f;
}

/**
 * PBFT 3-Phase State Machine Simulator.
 */
export class PbftNode {
  readonly id: number;
  readonly N: number;
  readonly f: number;

  prepared = false;
  committed = false;

  private readonly prepareVotes = new Set<number>();
  private readonly commitVotes = new Set<number>();

  constructor(id: number, totalNodes = 4) {
    this.id = id;
    this.N = totalNodes;
    this.f = Math.floor((totalNodes - 1) / 3);
  }

  // Phase 1: Pre-Prepare from primary
  handlePrePrepare(view: number, seq: number, digest: string): boolean {
    return view >= 0 && seq >= 0 && digest.length > 0;
  }

  // Phase 2: Prepare from backups
  handlePrepare(fromNode: number, digest: string, expectedDigest: string): boolean {
    if (digest !== expectedDigest) return false;
    this.prepareVotes.add(fromNode);
    // Mutant bug: requires only f prepares instead of 2f prepares.
    if (this.prepareVotes.size >= this.f) {
      this.prepared = true;
    }
    return this.prepared;
  }

  // Phase 3: Commit
  handleCommit(fromNode: number, digest: string, expectedDigest: string): boolean {
    if (digest !== expectedDigest) return false;
    this.commitVotes.add(fromNode);
    // Requires 2f + 1 commit messages
    if (this.commitVotes.size >= 2 * this.f + 1) {
      this.committed = true;
    }
    return this.committed;
  }
}
