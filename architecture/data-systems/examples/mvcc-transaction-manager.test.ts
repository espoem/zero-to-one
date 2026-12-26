import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MVCCTransactionManager,
  type Snapshot,
  type VersionedRow,
} from './lib/mvcc-transaction-manager.ts';

export { MVCCTransactionManager, type Snapshot, type VersionedRow };

describe('Multi-Version Concurrency Control (MVCC) & Isolation', () => {
  interface Doctor {
    name: string;
    onCall: boolean;
  }

  it('provides consistent snapshot isolation without blocking readers', () => {
    const mvcc = new MVCCTransactionManager<{ balance: number }>();
    const t0 = mvcc.beginTransaction();
    mvcc.insert(t0, 'acc1', { balance: 100 });
    mvcc.commit(t0.txnId);

    // T1 begins
    const t1 = mvcc.beginTransaction();
    assert.equal(mvcc.get(t1, 'acc1')?.data.balance, 100);

    // Concurrent T2 updates acc1 and commits
    const t2 = mvcc.beginTransaction();
    mvcc.update(t2, 'acc1', { balance: 250 });
    mvcc.commit(t2.txnId);

    // T1 continues: observes its original snapshot of 100 (non-repeatable read prevented!)
    assert.equal(mvcc.get(t1, 'acc1')?.data.balance, 100);
    mvcc.commit(t1.txnId);

    // T3 begins after T2 committed: observes 250
    const t3 = mvcc.beginTransaction();
    assert.equal(mvcc.get(t3, 'acc1')?.data.balance, 250);
    mvcc.commit(t3.txnId);
  });

  it('demonstrates the classic Write Skew anomaly under standard Snapshot Isolation', () => {
    const mvcc = new MVCCTransactionManager<Doctor>();
    const t0 = mvcc.beginTransaction();
    mvcc.insert(t0, 'alice', { name: 'Alice', onCall: true });
    mvcc.insert(t0, 'bob', { name: 'Bob', onCall: true });
    mvcc.commit(t0.txnId);

    // Constraint: At least 1 doctor must be on call
    // Concurrent Transaction 1 (Alice requests off-call)
    const t1 = mvcc.beginTransaction();
    const onCallDoctorsT1 = mvcc.scan(t1, (d) => d.onCall);
    assert.equal(onCallDoctorsT1.length, 2); // 2 on call, Alice feels safe to leave

    // Concurrent Transaction 2 (Bob requests off-call)
    const t2 = mvcc.beginTransaction();
    const onCallDoctorsT2 = mvcc.scan(t2, (d) => d.onCall);
    assert.equal(onCallDoctorsT2.length, 2); // 2 on call, Bob feels safe to leave

    // Alice updates her row and commits
    mvcc.update(t1, 'alice', { name: 'Alice', onCall: false });
    mvcc.commit(t1.txnId);

    // Bob updates his row and commits (disjoint write sets: no write conflict!)
    mvcc.update(t2, 'bob', { name: 'Bob', onCall: false });
    mvcc.commit(t2.txnId);

    // Result under Snapshot Isolation: Write Skew occurred! ZERO doctors on call!
    const tAudit = mvcc.beginTransaction();
    const finalOnCall = mvcc.scan(tAudit, (d) => d.onCall);
    assert.equal(finalOnCall.length, 0); // Invariant violated!
    mvcc.commit(tAudit.txnId);
  });

  it('prevents Write Skew using Serializable Snapshot Isolation (SSI) dependency tracking', () => {
    const mvcc = new MVCCTransactionManager<Doctor>();
    const t0 = mvcc.beginTransaction();
    mvcc.insert(t0, 'alice', { name: 'Alice', onCall: true });
    mvcc.insert(t0, 'bob', { name: 'Bob', onCall: true });
    mvcc.commit(t0.txnId);

    const t1 = mvcc.beginTransaction();
    const t2 = mvcc.beginTransaction();

    // T1 reads Bob; T2 modifies Bob -> edge T1 -rw-> T2
    mvcc.recordRwEdge(t1.txnId, t2.txnId);

    // T2 reads Alice; T1 modifies Alice -> edge T2 -rw-> T1
    // Cycle forms: T1 -rw-> T2 -rw-> T1. T1 becomes a pivot!
    assert.throws(
      () => mvcc.recordRwEdge(t2.txnId, t1.txnId),
      /SSI Serialization Failure.*Dangerous Structure Detected/,
    );
  });

  it('refuses a pivot whose outgoing rw-edge appears last', () => {
    const mvcc = new MVCCTransactionManager<number>();
    const [t1, t2, t3] = [1, 2, 3].map(() => mvcc.beginTransaction().txnId);

    mvcc.recordRwEdge(t1!, t2!);
    assert.throws(() => mvcc.recordRwEdge(t2!, t3!), /Txn 2 is a pivot/);
  });
});
