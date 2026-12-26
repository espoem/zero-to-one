// Faithful copy of architecture/distributed-systems/examples/lib/raft.ts
// with one seeded bug: a candidate does not step down for the leader of its own term.
/**
 * Log entry in Raft.
 */
export interface RaftLogEntry {
  term: number;
  index: number;
  cmd: string;
}

/**
 * Raft Server implementation.
 */
export class RaftServer {
  readonly id: number;
  currentTerm = 0;
  votedFor: number | null = null;
  log: RaftLogEntry[] = [{ term: 0, index: 0, cmd: '__INIT__' }];
  commitIndex = 0;
  lastApplied = 0;

  state: 'FOLLOWER' | 'CANDIDATE' | 'LEADER' = 'FOLLOWER';
  votesReceived = new Set<number>();

  constructor(id: number) {
    this.id = id;
  }

  get lastLog(): RaftLogEntry {
    return this.log[this.log.length - 1]!;
  }

  // --- Election Logic ---
  startElection(): { term: number; lastLogIndex: number; lastLogTerm: number } {
    this.state = 'CANDIDATE';
    this.currentTerm++;
    this.votedFor = this.id;
    this.votesReceived.clear();
    this.votesReceived.add(this.id);

    return {
      term: this.currentTerm,
      lastLogIndex: this.lastLog.index,
      lastLogTerm: this.lastLog.term,
    };
  }

  handleRequestVote(
    candidateId: number,
    candidateTerm: number,
    candidateLastIndex: number,
    candidateLastTerm: number,
  ): boolean {
    if (candidateTerm > this.currentTerm) {
      this.currentTerm = candidateTerm;
      this.state = 'FOLLOWER';
      this.votedFor = null;
    }

    if (candidateTerm < this.currentTerm) {
      return false;
    }

    // Voting restriction check: candidate log must be >= receiver log
    const myLast = this.lastLog;
    const isUpToDate =
      candidateLastTerm > myLast.term ||
      (candidateLastTerm === myLast.term && candidateLastIndex >= myLast.index);

    if ((this.votedFor === null || this.votedFor === candidateId) && isUpToDate) {
      this.votedFor = candidateId;
      return true;
    }

    return false;
  }

  recordVote(voterId: number, granted: boolean, clusterSize: number): boolean {
    if (this.state !== 'CANDIDATE') return false;
    if (granted) {
      this.votesReceived.add(voterId);
      const majority = Math.floor(clusterSize / 2) + 1;
      if (this.votesReceived.size >= majority) {
        this.state = 'LEADER';
        return true; // Leader elected!
      }
    }
    return false;
  }

  // --- Replication Logic ---
  replicateCommand(cmd: string): RaftLogEntry {
    if (this.state !== 'LEADER') throw new Error('Not leader');
    const newEntry: RaftLogEntry = {
      term: this.currentTerm,
      index: this.lastLog.index + 1,
      cmd,
    };
    this.log.push(newEntry);
    return newEntry;
  }

  handleAppendEntries(
    term: number,
    prevLogIndex: number,
    prevLogTerm: number,
    entries: RaftLogEntry[],
    leaderCommit: number,
  ): boolean {
    if (term > this.currentTerm) {
      this.currentTerm = term;
      this.state = 'FOLLOWER';
      this.votedFor = null;
    }

    if (term < this.currentTerm) {
      return false;
    }

    // Check if receiver has matching entry at prevLogIndex
    if (this.log.length <= prevLogIndex || this.log[prevLogIndex]!.term !== prevLogTerm) {
      return false;
    }

    // Append entries and truncate conflicting suffix
    let insertIdx = prevLogIndex + 1;
    for (const entry of entries) {
      if (insertIdx < this.log.length) {
        if (this.log[insertIdx]!.term !== entry.term) {
          this.log = this.log.slice(0, insertIdx);
          this.log.push(entry);
        }
      } else {
        this.log.push(entry);
      }
      insertIdx++;
    }

    // Entries after the last new one are not verified. They may come from an old leader.
    const lastNewIndex = prevLogIndex + entries.length;
    this.commitIndex = Math.max(this.commitIndex, Math.min(leaderCommit, lastNewIndex));
    return true;
  }
}
