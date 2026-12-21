/**
 * Module 04 — keyed list reconciliation with row identity.
 *
 * Implements the prefix/suffix trimming plus key-map reconciliation taught in
 * Module 04 §2.1. Keys must be unique. Rows are objects with a stable `rowId`
 * and an `alive` flag: surviving keys keep the same object, new keys get a new
 * row, removed keys are marked dead and disposed.
 */

export interface KeyedRow {
  key: string;
  rowId: number;
  index: number;
  alive: boolean;
}

export interface KeyedUpdateResult {
  created: string[];
  disposed: string[];
  moved: string[];
}

export class KeyedList {
  rows: KeyedRow[] = [];
  nextRowId = 1;
  createdCount = 0;
  disposedCount = 0;

  update(newKeys: string[]): KeyedUpdateResult {
    const oldLen = this.rows.length;
    const newLen = newKeys.length;
    let start = 0;
    while (start < oldLen && start < newLen && this.rows[start]!.key === newKeys[start]) {
      start += 1;
    }
    let endOld = oldLen - 1;
    let endNew = newLen - 1;
    while (endOld >= start && endNew >= start && this.rows[endOld]!.key === newKeys[endNew]) {
      endOld -= 1;
      endNew -= 1;
    }

    const nextRows: KeyedRow[] = [];
    for (let i = 0; i < start; i += 1) nextRows.push(this.rows[i]!);

    const oldMiddle: KeyedRow[] = [];
    for (let i = start; i <= endOld; i += 1) oldMiddle.push(this.rows[i]!);

    const newMiddle: string[] = [];
    for (let i = start; i <= endNew; i += 1) newMiddle.push(newKeys[i]!);

    const created: string[] = [];
    const disposed: string[] = [];
    const moved: string[] = [];

    const usedOld: boolean[] = [];
    for (let i = 0; i < oldMiddle.length; i += 1) usedOld.push(false);

    for (let i = 0; i < newMiddle.length; i += 1) {
      const key = newMiddle[i]!;
      const targetIndex = start + i;
      let matched = -1;
      for (let j = 0; j < oldMiddle.length; j += 1) {
        if (!usedOld[j] && oldMiddle[j]!.key === key) {
          matched = j;
          break;
        }
      }
      if (matched !== -1) {
        usedOld[matched] = true;
        const row = oldMiddle[matched]!;
        if (row.index !== targetIndex) moved.push(key);
        row.index = targetIndex;
        nextRows.push(row);
      } else {
        const row: KeyedRow = { key, rowId: this.nextRowId, index: targetIndex, alive: true };
        this.nextRowId += 1;
        this.createdCount += 1;
        created.push(key);
        nextRows.push(row);
      }
    }

    for (let j = 0; j < oldMiddle.length; j += 1) {
      if (!usedOld[j]) {
        const row = oldMiddle[j]!;
        row.alive = false;
        this.disposedCount += 1;
        disposed.push(row.key);
      }
    }

    for (let i = endOld + 1; i < oldLen; i += 1) {
      const row = this.rows[i]!;
      const targetIndex = i - oldLen + newLen;
      if (row.index !== targetIndex) moved.push(row.key);
      row.index = targetIndex;
      nextRows.push(row);
    }

    this.rows = nextRows;
    return { created, disposed, moved };
  }
}
