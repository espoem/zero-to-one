import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { type RaftLogEntry, RaftServer } from './lib/raft.ts';

export { type RaftLogEntry, RaftServer };

describe('Module 07: Raft Consensus Invariants & Safety Verification', () => {
  test('Election Safety: At most one leader can be elected in a given term', () => {
    // 3 nodes (0, 1, 2). Majority is 2.
    const cluster = [new RaftServer(0), new RaftServer(1), new RaftServer(2)];

    // Node 0 starts election for term 1
    const req = cluster[0]!.startElection();
    assert.equal(cluster[0]!.state, 'CANDIDATE');

    // Node 1 grants vote to Node 0
    const v1 = cluster[1]!.handleRequestVote(0, req.term, req.lastLogIndex, req.lastLogTerm);
    assert.equal(v1, true);
    const won = cluster[0]!.recordVote(1, v1, cluster.length);
    assert.equal(won, true);
    assert.equal(cluster[0]!.state, 'LEADER');

    // Concurrently, Node 2 attempts to start election in same term 1
    // (Simulating split vote attempt without incrementing term)
    const v0For2 = cluster[0]!.handleRequestVote(2, 1, 0, 0);
    const v1For2 = cluster[1]!.handleRequestVote(2, 1, 0, 0);
    // Both Node 0 and Node 1 already voted for Node 0, so both MUST reject Node 2!
    assert.equal(v0For2, false);
    assert.equal(v1For2, false);

    // Assert Election Safety invariant: exactly 1 leader in term 1
    const leaders = cluster.filter((s) => s.state === 'LEADER' && s.currentTerm === 1);
    assert.equal(leaders.length, 1);
  });

  test('Log Matching Invariant: Followers truncate uncommitted conflicts upon leader sync', () => {
    const leader = new RaftServer(0);
    const follower = new RaftServer(1);

    // Initial identical logs up to index 1, term 1
    leader.currentTerm = 2;
    leader.state = 'LEADER';
    leader.log = [
      { term: 0, index: 0, cmd: '__INIT__' },
      { term: 1, index: 1, cmd: 'set x=1' },
      { term: 2, index: 2, cmd: 'set x=2' },
    ];

    // Follower has uncommitted conflicting entry from an old partitioned term
    follower.currentTerm = 2;
    follower.log = [
      { term: 0, index: 0, cmd: '__INIT__' },
      { term: 1, index: 1, cmd: 'set x=1' },
      { term: 1, index: 2, cmd: 'set x=CONFLICT' },
    ];

    // Leader sends AppendEntries with prevLogIndex=1, prevLogTerm=1, entries=[{term:2, index:2, cmd:'set x=2'}]
    const success = follower.handleAppendEntries(leader.currentTerm, 1, 1, [leader.log[2]!], 2);
    assert.equal(success, true);

    // Conflict resolved: follower log matches leader identically
    assert.equal(follower.log[2]!.cmd, 'set x=2');
    assert.equal(follower.log[2]!.term, 2);
  });

  test('a heartbeat does not commit an entry that the leader did not verify', () => {
    const follower = new RaftServer(1);
    const stale = [
      { term: 1, index: 1, cmd: 'a' },
      { term: 1, index: 2, cmd: 'stale' },
    ];
    assert.ok(follower.handleAppendEntries(1, 0, 0, stale, 0));

    // The leader of term 2 has another entry at index 2 and has committed it with a majority.
    assert.ok(follower.handleAppendEntries(2, 1, 1, [], 2));
    assert.equal(follower.commitIndex, 1);
  });

  test('a candidate steps down for the leader of its own term', () => {
    const candidate = new RaftServer(1);
    candidate.startElection();
    assert.ok(candidate.handleAppendEntries(1, 0, 0, [], 0));
    assert.equal(candidate.state, 'FOLLOWER');
  });

  test('Voting restriction prevents stale nodes from winning elections', () => {
    const s0 = new RaftServer(0);
    const s1 = new RaftServer(1);

    // s0 has a log with term 2, index 5
    s0.log.push({ term: 2, index: 5, cmd: 'cmd5' });
    s0.currentTerm = 2;

    // s1 was partitioned and only has log with term 1, index 2
    s1.log.push({ term: 1, index: 2, cmd: 'cmd2' });
    s1.currentTerm = 3; // Even though s1 has a higher term!

    // s1 requests vote from s0
    const voteGranted = s0.handleRequestVote(1, s1.currentTerm, 2, 1);
    // s0 must REJECT s1 because s1's log is stale (term 1 < term 2)
    assert.equal(voteGranted, false);
  });
});
