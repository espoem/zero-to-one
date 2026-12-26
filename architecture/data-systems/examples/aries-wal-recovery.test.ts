import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ARIESRecoveryEngine, type LogRecord } from './lib/aries-wal-recovery.ts';

export { ARIESRecoveryEngine, type LogRecord };

describe('ARIES Crash Recovery Algorithm', () => {
  it('correctly executes Analysis, Redo, and Undo with CLR logging', () => {
    const aries = new ARIESRecoveryEngine();

    // T1 begins and commits
    const l1 = aries.appendLog(1, 'BEGIN', 0);
    const l2 = aries.appendLog(1, 'UPDATE', l1.lsn, { pageId: 10, beforeVal: 0, afterVal: 100 });
    // Simulate disk page 10 was flushed to disk with LSN l2
    aries.diskPages.set(10, { value: 100, pageLsn: l2.lsn });
    aries.appendLog(1, 'COMMIT', l2.lsn);

    // T2 begins and modifies page 20, but system crashes BEFORE commit! (T2 is a Loser)
    const l4 = aries.appendLog(2, 'BEGIN', 0);
    const l5 = aries.appendLog(2, 'UPDATE', l4.lsn, { pageId: 20, beforeVal: 0, afterVal: 999 });
    // Page 20 was flushed to disk (Steal policy!)
    aries.diskPages.set(20, { value: 999, pageLsn: l5.lsn });

    // CRASH OCCURS HERE!
    const { loserTxns, undoneLsns } = aries.recover();

    // Analysis correctly identified T2 as loser
    assert.deepEqual(Array.from(loserTxns), [2]);

    // Redo skipped page 10 (already on disk), and Undo rolled back page 20
    assert.equal(undoneLsns.includes(l5.lsn), true);

    // Page 20 successfully reverted to beforeVal (0)
    assert.equal(aries.diskPages.get(20)?.value, 0);
    // Page 10 committed value (100) preserved
    assert.equal(aries.diskPages.get(10)?.value, 100);

    // Verified a CLR was appended to the log
    const lastRec = aries.log[aries.log.length - 1]!;
    assert.equal(lastRec.type, 'CLR');
    assert.equal(lastRec.afterVal, 0);
  });

  it('rolls back a transaction that was open at the checkpoint', () => {
    const aries = new ARIESRecoveryEngine();
    const begin = aries.appendLog(2, 'BEGIN', 0);
    const update = aries.appendLog(2, 'UPDATE', begin.lsn, {
      pageId: 20,
      beforeVal: 0,
      afterVal: 999,
    });
    aries.diskPages.set(20, { value: 999, pageLsn: update.lsn });
    aries.checkpoint();

    const { loserTxns, undoneLsns } = aries.recover();
    assert.deepEqual([...loserTxns], [2]);
    assert.deepEqual(undoneLsns, [update.lsn]);
    assert.equal(aries.diskPages.get(20)?.value, 0);
  });

  it('recovers an empty log after a checkpoint', () => {
    const aries = new ARIESRecoveryEngine();
    aries.checkpoint();
    assert.equal(aries.recover().loserTxns.size, 0);
  });

  it('guarantees crash-during-recovery idempotency via Compensation Log Records (CLRs)', () => {
    const aries = new ARIESRecoveryEngine();

    // T1 modifies page 10 (from 0 to 50), then crashes
    const l1 = aries.appendLog(1, 'BEGIN', 0);
    const l2 = aries.appendLog(1, 'UPDATE', l1.lsn, { pageId: 10, beforeVal: 0, afterVal: 50 });
    aries.diskPages.set(10, { value: 50, pageLsn: l2.lsn });

    // Simulate recovery begins, writes CLR, but CRASHES AGAIN!
    const clr = aries.appendLog(1, 'CLR', l2.lsn, {
      pageId: 10,
      beforeVal: 50,
      afterVal: 0,
      undoNextLsn: l1.lsn,
    });
    aries.diskPages.set(10, { value: 0, pageLsn: clr.lsn });

    // Second recovery runs
    aries.recover();

    // The CLR was not undone; page 10 remains 0
    assert.equal(aries.diskPages.get(10)?.value, 0);
  });
});
