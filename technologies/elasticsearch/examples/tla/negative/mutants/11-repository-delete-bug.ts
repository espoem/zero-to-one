// Seeded-bug copy of Repository from examples/lib/ops.ts: delete() removes blobs still referenced by other snapshots.

export interface Snapshot {
  name: string;
  takenAt: number;
  files: Set<string>;
}
export class RepositoryDeleteBug {
  blobs = new Set<string>();
  snapshots: Snapshot[] = [];

  /** Incremental at the file level: only segment files not already in the repository are uploaded. */
  snapshot(
    name: string,
    segmentFiles: string[],
    takenAt: number,
  ): { uploaded: number; reused: number } {
    let uploaded = 0;
    for (const f of segmentFiles)
      if (!this.blobs.has(f)) {
        this.blobs.add(f);
        uploaded++;
      }
    this.snapshots.push({ name, takenAt, files: new Set(segmentFiles) });
    return { uploaded, reused: segmentFiles.length - uploaded };
  }

  /** Deleting a snapshot only deletes blobs no other snapshot references. */
  delete(name: string): number {
    const doomed = this.snapshots.filter((s) => s.name === name);
    this.snapshots = this.snapshots.filter((s) => s.name !== name);
    // Seeded bug: removes every blob referenced by the deleted snapshot even if another snapshot still references it.
    let removed = 0;
    for (const s of doomed) for (const b of s.files) if (this.blobs.delete(b)) removed++;
    return removed;
  }

  /** SLM retention: delete snapshots older than expireAfter, keeping at least minCount and at most maxCount. */
  applyRetention(now: number, expireAfterMs: number, minCount: number, maxCount: number): string[] {
    const sorted = [...this.snapshots].sort((a, b) => b.takenAt - a.takenAt);
    const doomed: string[] = [];
    sorted.forEach((s, i) => {
      const overMax = i >= maxCount;
      const expired = now - s.takenAt > expireAfterMs && i >= minCount;
      if (overMax || expired) doomed.push(s.name);
    });
    for (const d of doomed) this.delete(d);
    return doomed;
  }
}
