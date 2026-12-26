// Seeded-bug spec: a heartbeat commits a stale entry of the follower (exit 12).
// Bounds: the leader of term 2 with two entries, one follower with an empty, equal or stale log, messages with every start, length and commit index, at most 3 messages in any order.
// Unmodeled: a change of the leader during the replication, the election itself, persistence, and how the leader finds the start for a follower.
import { RaftServer, type RaftLogEntry } from './mutants/07-raft-commits-unverified.ts';

const leaderLog: RaftLogEntry[] = [
  { term: 0, index: 0, cmd: '__INIT__' },
  { term: 1, index: 1, cmd: 'a' },
  { term: 2, index: 2, cmd: 'b' },
];

let follower = new RaftServer(1);
let steps = 0;
let accepted = false;

export function startWith(log: 'equal' | 'stale', isCandidate: boolean): void {
  if (steps > 0) return;
  const second = log === 'stale' ? { term: 1, index: 2, cmd: 'stale' } : leaderLog[2]!;
  follower = new RaftServer(1);
  follower.log = [leaderLog[0]!, leaderLog[1]!, second];
  follower.currentTerm = 1;
  if (isCandidate) follower.startElection();
}

/** Messages may be lost, repeated or late, so each one can come at any time. */
export function deliver(prev: 0 | 1 | 2, count: 0 | 1 | 2, commit: 0 | 1 | 2): void {
  if (steps >= 3 || prev + count > 2) return;
  steps += 1;
  const entries = leaderLog.slice(prev + 1, prev + 1 + count);
  accepted = follower.handleAppendEntries(2, prev, leaderLog[prev]!.term, entries, commit);
}

// Invariant: [Module 07 §2](../../../modules/07-raft-consensus-deep-dive.md#how-far-a-follower-commits)
// Each entry that the follower counts as committed is the entry of the leader at this index.
export function committedEntriesMatchTheLeader(): boolean {
  return follower.log
    .slice(0, follower.commitIndex + 1)
    .every((entry, index) => entry.cmd === leaderLog[index]!.cmd);
}

// Invariant: [Module 07 §2](../../../modules/07-raft-consensus-deep-dive.md#how-far-a-follower-commits)
// A server that accepted a message of the leader is a follower.
export function acceptingServerFollows(): boolean {
  return !accepted || follower.state === 'FOLLOWER';
}
