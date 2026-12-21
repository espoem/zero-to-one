// Mutant: GeoReplicatedBlob keeps the geo-redundant setting after unplanned failover.
export type GeoRedundancyBug = 'LRS' | 'ZRS' | 'GRS' | 'GZRS' | 'RA-GRS' | 'RA-GZRS';

interface TimestampedWrite {
  content: string;
  atMs: number;
}

export class GeoReplicatedBlobBug {
  writes: TimestampedWrite[] = [];
  secondaryContent = '';
  lastSyncTimeMs = 0;
  redundancy: GeoRedundancyBug;

  constructor(options?: { redundancy?: GeoRedundancyBug }) {
    this.redundancy =
      options !== undefined && options.redundancy !== undefined ? options.redundancy : 'GRS';
  }

  write(content: string, nowMs: number): void {
    this.writes.push({ content, atMs: nowMs });
  }

  replicate(nowMs: number): void {
    if (this.writes.length > 0) {
      this.secondaryContent = this.writes[this.writes.length - 1]!.content;
    }
    this.lastSyncTimeMs = nowMs;
  }

  lastSyncTime(): number {
    return this.lastSyncTimeMs;
  }

  readPrimary(): string | undefined {
    if (this.writes.length === 0) return undefined;
    return this.writes[this.writes.length - 1]!.content;
  }

  readSecondary(): { status: number; content?: string; stale?: boolean; code?: string } {
    if (this.redundancy === 'LRS' || this.redundancy === 'ZRS') {
      return { status: 409, code: 'SecondaryNotAvailable' };
    }
    if (this.redundancy === 'GRS' || this.redundancy === 'GZRS') {
      return { status: 403, code: 'SecondaryReadNotAllowed' };
    }
    let latestAt = 0;
    if (this.writes.length > 0) {
      latestAt = this.writes[this.writes.length - 1]!.atMs;
    }
    return {
      status: 200,
      content: this.secondaryContent,
      stale: latestAt > this.lastSyncTimeMs,
    };
  }

  unplannedFailover(nowMs: number): { lostWrites: number; newRedundancy: GeoRedundancyBug } {
    void nowMs;
    const kept: TimestampedWrite[] = [];
    let lost = 0;
    for (let i = 0; i < this.writes.length; i += 1) {
      const w = this.writes[i]!;
      if (w.atMs > this.lastSyncTimeMs) {
        lost += 1;
      } else {
        kept.push(w);
      }
    }
    this.writes = kept;
    this.secondaryContent = '';
    // Seeded bug: leaves redundancy as GRS instead of demoting to LRS.
    return { lostWrites: lost, newRedundancy: this.redundancy };
  }
}
