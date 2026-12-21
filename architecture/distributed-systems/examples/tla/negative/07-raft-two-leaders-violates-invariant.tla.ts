// Seeded failure: mutant omits votedFor check in handleRequestVote, electing two leaders in the same term.
// Bounds: 3 Raft servers (0, 1, 2); each node may start at most one election in term 1 or 2;
// total election/vote actions bounded to 5 steps.
// Unmodeled: AppendEntries replication, disk crash-restart amnesia, Pre-Vote, and Figure 8 commits.
import { RaftServer } from './mutants/07-raft-double-vote.ts';

let servers = [new RaftServer(0), new RaftServer(1), new RaftServer(2)];
let steps = 0;

export function startElection(node: 0 | 1 | 2): void {
  if (steps >= 5) return;
  const s = servers[node]!;
  if (s.currentTerm >= 2) return;
  s.startElection();
  steps += 1;
}

export function castVote(voter: 0 | 1 | 2, candidate: 0 | 1 | 2): void {
  if (steps >= 5 || voter === candidate) return;
  const v = servers[voter]!;
  const c = servers[candidate]!;
  if (c.state !== 'CANDIDATE') return;
  const granted = v.handleRequestVote(c.id, c.currentTerm, c.lastLog.index, c.lastLog.term);
  c.recordVote(voter, granted, 3);
  steps += 1;
}

// Invariant: [Module 07 §3](../../../modules/07-raft-consensus-deep-dive.md#3-the-five-core-raft-safety-properties)
// Election Safety: in every term in {1, 2}, at most one server may hold the LEADER role.
export function electionSafetyPerTerm(): boolean {
  const leadersT1 = servers.filter((s) => s.state === 'LEADER' && s.currentTerm === 1).length;
  const leadersT2 = servers.filter((s) => s.state === 'LEADER' && s.currentTerm === 2).length;
  return leadersT1 <= 1 && leadersT2 <= 1;
}
