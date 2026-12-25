// Seeded bug: full_page_writes forced off, so torn-page recovery can fail.
export interface WalRecord {
  lsn: number;
  pageId: number;
  kind: 'FPI' | 'DELTA';
  timeline: number;
}

/**
 * Models PostgreSQL full_page_writes torn-page defense across checkpoints and crashes.
 * On the first modification to a page after a checkpoint, WAL must record a Full Page Image (FPI)
 * before subsequent delta records so a torn-page crash can always be reconstructed cleanly.
 */
export class WalFpiTrackerBug {
  readonly fullPageWrites: boolean;
  lsn = 0;
  lastCheckpointLsn = 0;
  timeline = 1;
  checkpointActivePages: number[] = [];
  wal: WalRecord[] = [];
  tornUnrecoverable = false;
  recovered = false;

  constructor(_fullPageWrites: boolean) {
    // Seeded bug: full_page_writes forced off.
    this.fullPageWrites = false;
  }

  writePage(pageId: number): void {
    if (this.recovered) return;
    const seenSinceCheckpoint = this.checkpointActivePages.includes(pageId);
    if (!seenSinceCheckpoint) {
      this.checkpointActivePages.push(pageId);
      if (this.fullPageWrites) {
        this.lsn += 1;
        this.wal.push({ lsn: this.lsn, pageId, kind: 'FPI', timeline: this.timeline });
      }
    }
    this.lsn += 1;
    this.wal.push({ lsn: this.lsn, pageId, kind: 'DELTA', timeline: this.timeline });
  }

  checkpoint(): void {
    if (this.recovered) return;
    this.checkpointActivePages = [];
    this.lastCheckpointLsn = this.lsn;
  }

  crashWithTornPageAndRecover(pageId: number): boolean {
    if (!this.checkpointActivePages.includes(pageId)) {
      this.recovered = true;
      return true;
    }

    let hasFpi = false;
    for (const rec of this.wal) {
      if (rec.lsn > this.lastCheckpointLsn && rec.pageId === pageId && rec.kind === 'FPI') {
        hasFpi = true;
        break;
      }
    }

    this.recovered = true;
    if (!hasFpi) {
      this.tornUnrecoverable = true;
      return false;
    }
    // Crash recovery continues on the same timeline.
    return true;
  }

  /** Ends archive or standby recovery: only this branches to a new timeline ID. */
  promote(): void {
    this.timeline += 1;
  }
}

export function walFilenamePrefix(timeline: number): string {
  return timeline.toString(16).padStart(8, '0').toUpperCase();
}
