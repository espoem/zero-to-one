// Pure model of SQLite WAL snapshots, appends and checkpoints (Module 06 §1, §2.4, §3, §6).
export interface WalFrame {
  pgno: number;
  value: number;
  commit: boolean;
}

export interface WalReader {
  id: string;
  snapshot: number;
  active: boolean;
}

export interface WalRecord {
  valid: boolean;
  commitSize: number;
  pgno: number;
}

/** Decode the visible end of a WAL: stop at the first invalid frame; only commit frames extend mxFrame. */
export function recoverWalIndex(frames: readonly WalRecord[]): {
  mxFrame: number;
  indexedThrough: number;
} {
  let mxFrame = 0;
  let indexedThrough = 0;
  for (let i = 0; i < frames.length; i += 1) {
    const f = frames[i]!;
    if (!f.valid) break;
    indexedThrough = i + 1;
    if (f.commitSize !== 0) mxFrame = i + 1;
  }
  return { mxFrame, indexedThrough };
}

export class WalSnapshotModelBug {
  frames: WalFrame[] = [];
  basePages: number[] = [0, 0];
  dbPages: number[] = [0, 0];
  readers: WalReader[] = [];
  copiedThrough = 0;
  walReset = false;
  nextValue = 1;

  private readerIndex(id: string): number {
    for (let i = 0; i < this.readers.length; i += 1) {
      if (this.readers[i]!.id === id) return i;
    }
    return -1;
  }

  private isActive(id: string): boolean {
    const i = this.readerIndex(id);
    if (i < 0) return false;
    return this.readers[i]!.active;
  }

  /** Last commit frame index in the log (0 when only uncommitted frames exist). */
  mxFrame(): number {
    let mx = 0;
    for (let i = 0; i < this.frames.length; i += 1) {
      if (this.frames[i]!.commit) mx = i + 1;
    }
    return mx;
  }

  /** A read transaction marks its snapshot at the last commit frame currently in the WAL. */
  beginRead(id: string): void {
    const i = this.readerIndex(id);
    if (i >= 0) {
      this.readers[i]!.snapshot = this.mxFrame();
      this.readers[i]!.active = true;
    } else {
      this.readers.push({ id, snapshot: this.mxFrame(), active: true });
    }
  }

  endRead(id: string): void {
    const i = this.readerIndex(id);
    if (i >= 0) this.readers[i]!.active = false;
  }

  /** Append one committed transaction touching a single page. */
  commitWrite(pgno: number): void {
    this.frames.push({ pgno, value: this.nextValue, commit: true });
    this.nextValue += 1;
  }

  /** Oldest snapshot any active reader can still observe; the current WAL end if none. */
  safeFrame(): number {
    let safe = this.mxFrame();
    for (let i = 0; i < this.readers.length; i += 1) {
      const r = this.readers[i]!;
      if (r.active && r.snapshot < safe) safe = r.snapshot;
    }
    return safe;
  }

  /** Value of page p visible at a given frame index. */
  private valueAt(snapshot: number, pgno: number): number {
    let value = this.basePages[pgno - 1]!;
    for (let i = 0; i < snapshot && i < this.frames.length; i += 1) {
      const f = this.frames[i]!;
      if (f.pgno === pgno) value = f.value;
    }
    return value;
  }

  /** Read a page through the wal-index: latest frame <= snapshot, else the database file. */
  readPage(id: string, pgno: number): number {
    const ri = this.readerIndex(id);
    const snapshot = ri >= 0 ? this.readers[ri]!.snapshot : this.mxFrame();
    let value = this.dbPages[pgno - 1]!;
    for (let i = 0; i < this.frames.length; i += 1) {
      const f = this.frames[i]!;
      if (i + 1 <= snapshot && f.pgno === pgno) value = f.value;
    }
    return value;
  }

  /** PASSIVE checkpoint: copy, per page, the latest frame at or before the oldest live snapshot. */
  checkpointPassive(): number {
    // Seeded bug: checkpoints up to the WAL end, ignoring the oldest live reader snapshot.
    const safe = this.mxFrame();
    let copied = 0;
    for (let p = 1; p <= this.basePages.length; p += 1) {
      let latest = 0;
      for (let i = 0; i < safe && i < this.frames.length; i += 1) {
        if (this.frames[i]!.pgno === p) latest = i + 1;
      }
      if (latest > this.copiedThrough) {
        this.dbPages[p - 1] = this.frames[latest - 1]!.value;
        copied += 1;
      }
    }
    if (safe > this.copiedThrough) this.copiedThrough = safe;
    return copied;
  }

  /** TRUNCATE checkpoint: completes and resets the WAL only when no reader is active. */
  checkpointTruncate(): 'OK' | 'BUSY' {
    let active = false;
    for (let i = 0; i < this.readers.length; i += 1) {
      if (this.readers[i]!.active) active = true;
    }
    if (active) return 'BUSY';
    this.checkpointPassive();
    this.frames = [];
    this.copiedThrough = 0;
    for (let p = 0; p < this.basePages.length; p += 1) {
      this.basePages[p] = this.dbPages[p]!;
    }
    this.walReset = true;
    return 'OK';
  }

  /** Invariant: every active reader observes exactly the values at its own snapshot. */
  snapshotIsolationHolds(): boolean {
    for (let r = 0; r < this.readers.length; r += 1) {
      const reader = this.readers[r]!;
      if (!reader.active) continue;
      for (let p = 1; p <= this.basePages.length; p += 1) {
        const expected = this.valueAt(reader.snapshot, p);
        let got = this.dbPages[p - 1]!;
        for (let i = 0; i < this.frames.length; i += 1) {
          const f = this.frames[i]!;
          if (i + 1 <= reader.snapshot && f.pgno === p) got = f.value;
        }
        if (got !== expected) return false;
      }
    }
    return true;
  }
}
