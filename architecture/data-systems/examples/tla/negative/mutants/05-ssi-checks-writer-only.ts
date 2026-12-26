// Faithful copy of architecture/data-systems/examples/lib/mvcc-transaction-manager.ts
// with one seeded bug: only the writer of the new edge is checked, so a pivot whose second edge goes out is missed.
export interface VersionedRow<T> {
  id: string;
  data: T;
  xmin: number; // Created by txn_id
  xmax: number | null; // Deleted/superseded by txn_id
}

export interface Snapshot {
  txnId: number;
  activeTxnIds: Set<number>;
}

export class MVCCTransactionManager<T> {
  private currentTxnId = 1;
  readonly committedTxns = new Set<number>();
  readonly activeTxns = new Set<number>();
  readonly table: VersionedRow<T>[] = [];

  // SSI Dependency Tracking: rw-antidependencies
  readonly inRwEdges = new Map<number, Set<number>>(); // T -> set of T' where T' -rw-> T
  readonly outRwEdges = new Map<number, Set<number>>(); // T -> set of T' where T -rw-> T'

  beginTransaction(): Snapshot {
    const txnId = this.currentTxnId++;
    const snapshot: Snapshot = {
      txnId,
      activeTxnIds: new Set(this.activeTxns),
    };
    this.activeTxns.add(txnId);
    this.inRwEdges.set(txnId, new Set());
    this.outRwEdges.set(txnId, new Set());
    return snapshot;
  }

  commit(txnId: number): void {
    if (!this.activeTxns.has(txnId)) throw new Error('Transaction not active');
    this.activeTxns.delete(txnId);
    this.committedTxns.add(txnId);
  }

  abort(txnId: number): void {
    if (!this.activeTxns.has(txnId)) throw new Error('Transaction not active');
    this.activeTxns.delete(txnId);
  }

  insert(snapshot: Snapshot, id: string, data: T): void {
    this.table.push({
      id,
      data,
      xmin: snapshot.txnId,
      xmax: null,
    });
  }

  update(snapshot: Snapshot, id: string, newData: T): void {
    // 1. Find currently visible row
    const visible = this.get(snapshot, id);
    if (!visible) {
      throw new Error(`Row ${id} not found or not visible`);
    }

    // First-committer-wins check
    if (
      visible.xmax !== null &&
      (this.activeTxns.has(visible.xmax) || this.committedTxns.has(visible.xmax))
    ) {
      throw new Error(`Write-write conflict on row ${id}: already modified by txn ${visible.xmax}`);
    }

    // 2. Mark old version as superseded by this txn
    visible.xmax = snapshot.txnId;

    // 3. Insert new version
    this.table.push({
      id,
      data: newData,
      xmin: snapshot.txnId,
      xmax: null,
    });
  }

  get(snapshot: Snapshot, id: string): VersionedRow<T> | null {
    // Search in reverse for latest visible version
    for (let i = this.table.length - 1; i >= 0; i--) {
      const row = this.table[i]!;
      if (row.id === id && this.isVisible(row, snapshot)) {
        return row;
      }
    }
    return null;
  }

  scan(snapshot: Snapshot, predicate?: (data: T) => boolean): T[] {
    const results: T[] = [];
    const seenIds = new Set<string>();

    for (let i = this.table.length - 1; i >= 0; i--) {
      const row = this.table[i]!;
      if (!seenIds.has(row.id)) {
        if (this.isVisible(row, snapshot)) {
          seenIds.add(row.id);
          if (!predicate || predicate(row.data)) {
            results.push(row.data);
          }
        }
      }
    }
    return results;
  }

  private isVisible(row: VersionedRow<T>, snapshot: Snapshot): boolean {
    const { txnId, activeTxnIds } = snapshot;

    // 1. Was it created by this transaction?
    if (row.xmin === txnId) {
      return row.xmax === null || row.xmax !== txnId;
    }

    // 2. Was it created after our snapshot started?
    if (row.xmin > txnId) return false;

    // 3. Did creating transaction commit before our snapshot?
    const createdCommitted = this.committedTxns.has(row.xmin) && !activeTxnIds.has(row.xmin);
    if (!createdCommitted) return false;

    // 4. Was it deleted?
    if (row.xmax === null) return true;

    // If deleted by this transaction, it is NOT visible
    if (row.xmax === txnId) return false;

    // If deleted by a transaction that started AFTER our snapshot, deletion is NOT visible
    if (row.xmax > txnId) return true;

    // If deleted by a transaction active when our snapshot was taken, deletion is NOT visible
    if (activeTxnIds.has(row.xmax)) return true;

    // If deleted by a transaction committed before our snapshot, NOT visible
    const deletedCommitted = this.committedTxns.has(row.xmax);
    return !deletedCommitted;
  }

  // SSI: Register an rw-antidependency: Reader T1 read a version that Writer T2 overwrote
  recordRwEdge(readerTxnId: number, writerTxnId: number): void {
    if (readerTxnId === writerTxnId) return;

    this.outRwEdges.get(readerTxnId)?.add(writerTxnId);
    this.inRwEdges.get(writerTxnId)?.add(readerTxnId);

    // Dangerous structure: T_in -rw-> T_pivot -rw-> T_out. The new edge can make either end the pivot.
    for (const txnId of [writerTxnId]) {
      if (this.inRwEdges.get(txnId)?.size && this.outRwEdges.get(txnId)?.size) {
        throw new Error(
          `SSI Serialization Failure (Dangerous Structure Detected): Txn ${txnId} is a pivot between rw-dependencies! Aborting to prevent Write Skew.`,
        );
      }
    }
  }
}
