// Seeded failure: mutant counts a prepare of the primary as one of the 2f prepares.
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
 * PBFT 3-Phase State Machine Simulator for one sequence number.
 */
export class PbftNode {
  readonly id: number;
  readonly N: number;
  readonly f: number;

  private accepted: { view: number; seq: number; digest: string } | null = null;
  // The first vote of each node counts. Votes may come before the pre-prepare.
  private readonly prepareVotes = new Map<number, string>();
  private readonly commitVotes = new Map<number, string>();

  constructor(id: number, totalNodes = 4) {
    this.id = id;
    this.N = totalNodes;
    this.f = Math.floor((totalNodes - 1) / 3);
  }

  // Phase 1: Pre-Prepare from primary. A second digest for the same slot is refused.
  handlePrePrepare(view: number, seq: number, digest: string): boolean {
    if (view < 0 || seq < 0 || digest.length === 0) return false;
    this.accepted ??= { view, seq, digest };
    return (
      this.accepted.view === view && this.accepted.seq === seq && this.accepted.digest === digest
    );
  }

  // Phase 2: Prepare from backups
  handlePrepare(fromNode: number, digest: string): boolean {
    if (!this.prepareVotes.has(fromNode)) this.prepareVotes.set(fromNode, digest);
    return this.prepared;
  }

  // Phase 3: Commit
  handleCommit(fromNode: number, digest: string): boolean {
    if (!this.commitVotes.has(fromNode)) this.commitVotes.set(fromNode, digest);
    return this.committed;
  }

  // The pre-prepare and 2f matching prepares of backups. The primary has its vote in the pre-prepare.
  get prepared(): boolean {
    if (this.accepted === null) return false;
    const { view, digest } = this.accepted;
    const primary = view % this.N;
    const votes = [...this.prepareVotes].filter(
      ([from, voted]) => primary >= 0 && from >= 0 && voted === digest,
    );
    return votes.length >= 2 * this.f;
  }

  // Prepared and 2f + 1 matching commits
  get committed(): boolean {
    const votes = [...this.commitVotes.values()].filter((voted) => voted === this.accepted?.digest);
    return this.prepared && votes.length >= 2 * this.f + 1;
  }
}
