// Faithful copy of ARIESRecoveryEngine from architecture/data-systems/examples/lib/aries-wal-recovery.ts
// with one seeded bug: the checkpoint does not store the open transactions.
export interface LogRecord {
  lsn: number;
  prevLsn: number;
  txnId: number;
  type: 'BEGIN' | 'UPDATE' | 'COMMIT' | 'CLR';
  pageId?: number;
  beforeVal?: number;
  afterVal?: number;
  undoNextLsn?: number; // Present on CLR records
}

export class ARIESRecoveryEngine {
  log: LogRecord[] = [];
  currentLsn = 1;
  checkpointLsn: number | null = null;
  /** The open transactions at the checkpoint, each with its last LSN. */
  checkpointTxns = new Map<number, number>();

  // Database pages on disk: pageId -> { value, pageLsn }
  diskPages = new Map<number, { value: number; pageLsn: number }>();

  appendLog(
    txnId: number,
    type: 'BEGIN' | 'UPDATE' | 'COMMIT' | 'CLR',
    prevLsn: number,
    opts?: { pageId?: number; beforeVal?: number; afterVal?: number; undoNextLsn?: number },
  ): LogRecord {
    const lsn = this.currentLsn++;
    const record: LogRecord = {
      lsn,
      prevLsn,
      txnId,
      type,
      ...opts,
    };
    this.log.push(record);
    return record;
  }

  checkpoint(): void {
    this.checkpointTxns = new Map();
    for (const rec of this.log) {
      if (rec.type === 'COMMIT') this.checkpointTxns.delete(rec.txnId);
    }
    this.checkpointLsn = this.currentLsn - 1;
  }

  recover(): { loserTxns: Set<number>; redoneLsns: number[]; undoneLsns: number[] } {
    const startLsn = Math.max(1, this.checkpointLsn ?? 1);

    // 1. Analysis Pass
    const activeTxns = new Set<number>(this.checkpointTxns.keys());
    const dirtyPageTable = new Map<number, number>(); // pageId -> recLsn
    const txnLastLsn = new Map<number, number>(this.checkpointTxns); // txnId -> lastLsn

    for (let i = startLsn - 1; i < this.log.length; i++) {
      const rec = this.log[i]!;
      txnLastLsn.set(rec.txnId, rec.lsn);

      if (rec.type === 'BEGIN') {
        activeTxns.add(rec.txnId);
      } else if (rec.type === 'COMMIT') {
        activeTxns.delete(rec.txnId);
      } else if (rec.type === 'UPDATE' && rec.pageId !== undefined) {
        if (!dirtyPageTable.has(rec.pageId)) {
          dirtyPageTable.set(rec.pageId, rec.lsn);
        }
      }
    }

    const loserTxns = new Set(activeTxns);
    let minRecLsn = this.log.length > 0 ? this.log[0]!.lsn : 1;
    for (const recLsn of dirtyPageTable.values()) {
      if (recLsn < minRecLsn) minRecLsn = recLsn;
    }

    // 2. Redo Pass (Repeating History)
    const redoneLsns: number[] = [];
    for (let i = minRecLsn - 1; i < this.log.length; i++) {
      const rec = this.log[i]!;
      if (rec.type === 'UPDATE' || rec.type === 'CLR') {
        const page = this.diskPages.get(rec.pageId!) ?? { value: 0, pageLsn: 0 };
        // Idempotency check: skip if page on disk already reflects this log record
        if (page.pageLsn < rec.lsn) {
          page.value = rec.afterVal!;
          page.pageLsn = rec.lsn;
          this.diskPages.set(rec.pageId!, page);
          redoneLsns.push(rec.lsn);
        }
      }
    }

    // 3. Undo Pass (Rolling back loser transactions in reverse)
    const undoneLsns: number[] = [];
    const undoCandidates: number[] = [];
    for (const loser of loserTxns) {
      const lastLsn = txnLastLsn.get(loser);
      if (lastLsn) undoCandidates.push(lastLsn);
    }

    while (undoCandidates.length > 0) {
      // Find the maximum LSN among all active loser transactions
      undoCandidates.sort((a, b) => b - a);
      const lsnToUndo = undoCandidates.shift()!;
      const rec = this.log[lsnToUndo - 1]!;

      if (rec.type === 'UPDATE') {
        // Rollback update: write CLR and revert value
        const clr = this.appendLog(rec.txnId, 'CLR', lsnToUndo, {
          pageId: rec.pageId,
          beforeVal: rec.afterVal,
          afterVal: rec.beforeVal,
          undoNextLsn: rec.prevLsn,
        });

        const page = this.diskPages.get(rec.pageId!)!;
        page.value = rec.beforeVal!;
        page.pageLsn = clr.lsn;
        undoneLsns.push(rec.lsn);

        if (rec.prevLsn > 0) {
          undoCandidates.push(rec.prevLsn);
        }
      } else if (rec.type === 'CLR' && rec.undoNextLsn && rec.undoNextLsn > 0) {
        // Skip already undone actions! Follow undoNextLsn
        undoCandidates.push(rec.undoNextLsn);
      } else if (rec.prevLsn > 0) {
        undoCandidates.push(rec.prevLsn);
      }
    }

    return { loserTxns, redoneLsns, undoneLsns };
  }
}
