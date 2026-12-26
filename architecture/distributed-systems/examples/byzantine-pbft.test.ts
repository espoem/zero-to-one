import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { PbftNode, canTolerateByzantine } from './lib/byzantine-pbft.ts';

export { PbftNode, canTolerateByzantine };

describe('Module 13: Byzantine Fault Tolerance & the 3f + 1 Bound', () => {
  test('Mathematical 3f + 1 bound: 2f + 1 fails, 3f + 1 succeeds for Byzantine tolerance', () => {
    // For f = 1 traitor:
    // 2f + 1 = 3 nodes: FAILS (1 crash + 1 traitor leaves 1 honest node, tied 1 vs 1)
    assert.equal(canTolerateByzantine(3, 1), false);

    // 3f + 1 = 4 nodes: SUCCEEDS ((4 - 2) = 2 honest nodes > 1 traitor)
    assert.equal(canTolerateByzantine(4, 1), true);

    // For f = 2 traitors:
    // 2f + 1 = 5 nodes: FAILS
    assert.equal(canTolerateByzantine(5, 2), false);
    // 3f + 1 = 7 nodes: SUCCEEDS
    assert.equal(canTolerateByzantine(7, 2), true);
  });

  test('PBFT reaches Prepared state on 2f prepares and Committed on 2f + 1 commits', () => {
    // N = 4 nodes, f = 1
    const node = new PbftNode(1, 4);

    const digest = 'sha256_hash_of_transaction_payload';
    assert.equal(node.handlePrePrepare(0, 1, digest), true);

    // Prepare phase: node needs 2f = 2 prepares (e.g. from node 1 and node 2)
    node.handlePrepare(1, digest);
    assert.equal(node.prepared, false); // only 1 prepare received

    node.handlePrepare(2, digest);
    assert.equal(node.prepared, true); // 2 prepares received -> PREPARED!

    // Commit phase: node needs 2f + 1 = 3 commits
    node.handleCommit(0, digest);
    node.handleCommit(1, digest);
    assert.equal(node.committed, false); // 2 commits received

    node.handleCommit(2, digest);
    assert.equal(node.committed, true); // 3 commits received -> COMMITTED!
  });

  test('a prepare of the primary is not one of the 2f prepares', () => {
    const node = new PbftNode(1, 4);
    node.handlePrePrepare(0, 1, 'd1');
    node.handlePrepare(0, 'd1');
    node.handlePrepare(1, 'd1');
    assert.equal(node.prepared, false);
    node.handlePrepare(3, 'd1');
    assert.equal(node.prepared, true);
  });

  test('a node refuses a second digest for the same slot and commits only when it is prepared', () => {
    const node = new PbftNode(1, 4);
    for (const from of [0, 2, 3]) node.handleCommit(from, 'd1');
    assert.equal(node.committed, false); // no pre-prepare yet

    assert.equal(node.handlePrePrepare(0, 1, 'd1'), true);
    assert.equal(node.handlePrePrepare(0, 1, 'd2'), false);
    assert.equal(node.committed, false); // no prepares yet

    node.handlePrepare(2, 'd1');
    node.handlePrepare(3, 'd1');
    assert.equal(node.committed, true); // the earlier commits count now
  });
});
