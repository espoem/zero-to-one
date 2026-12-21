import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { AbdRegister, ChainReplication, type ReplicaCell } from './lib/05-replication-quorums.ts';

export { AbdRegister, ChainReplication, type ReplicaCell };

describe('Module 05: Replication Protocols, Quorums & ABD', () => {
  test('Naive quorum without read-repair demonstrates new-then-old anomaly', () => {
    const reg = new AbdRegister(3); // nodes 0, 1, 2. Majority = 2

    // Writer writes W(1) to node 0 only (interrupted/delayed write)
    reg.replicas[0]!.version = 1;
    reg.replicas[0]!.val = 1;

    // Reader 1 queries quorum {0, 1} -> observes version 1, value 1
    const r1 = reg.readNaive([0, 1]);
    assert.equal(r1, 1);

    // Reader 2 queries quorum {1, 2} AFTER Reader 1 completed -> observes version 0, value 0!
    const r2 = reg.readNaive([1, 2]);
    assert.equal(r2, 0); // VIOLATION: saw old data after new data was observed!
  });

  test('ABD protocol with Read-Repair restores linearizability', () => {
    const reg = new AbdRegister(3);

    // Partial write to node 0
    reg.replicas[0]!.version = 1;
    reg.replicas[0]!.val = 1;

    // Reader 1 queries quorum {0, 1} and executes read-repair back to {1, 2}
    const r1 = reg.readWithRepair([0, 1], [1, 2]);
    assert.equal(r1, 1);

    // Node 1 was repaired during read 1!
    // Reader 2 queries quorum {1, 2} -> now guaranteed to see 1!
    const r2 = reg.readWithRepair([1, 2], [1, 2]);
    assert.equal(r2, 1); // Fixed!
  });

  test('Chain Replication guarantees linearizable reads at tail', () => {
    const chain = new ChainReplication(3);
    assert.equal(chain.readTail(), 0);

    chain.write(42);
    assert.equal(chain.readTail(), 42);
  });
});
