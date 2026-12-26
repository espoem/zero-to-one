// Faithful copy of EtcdMvccEngine from technologies/kubernetes/examples/ts/lib/kubernetes-model.ts
// with one seeded bug: a defragmentation also ends the alarm.

function utf8ByteLength(value: string): number {
  let bytes = 0;
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x800) {
      bytes += 2;
    } else if (
      code >= 0xd800 &&
      code <= 0xdbff &&
      i + 1 < value.length &&
      value.charCodeAt(i + 1) >= 0xdc00 &&
      value.charCodeAt(i + 1) <= 0xdfff
    ) {
      bytes += 4;
      i += 1;
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

export class EtcdMvccEngine {
  public revision = 1;
  public quotaBytes: number;
  /** The size of the database file, including pages that a compaction has freed. */
  public currentSizeBytes = 0;
  public alarmNoSpace = false;
  private freeBytes = 0;
  private compactedRevision = 0;
  /** Every version in the order of its revision. A version without a value is a deletion. */
  private history: { key: string; value?: string; revision: number }[] = [];

  constructor(quotaBytes = 2 * 1024 * 1024 * 1024) {
    // Default 2 GiB
    this.quotaBytes = quotaBytes;
  }

  put(key: string, value: string): { revision: number } {
    const size = utf8ByteLength(value);
    if (this.alarmNoSpace || this.currentSizeBytes + size >= this.quotaBytes) {
      this.alarmNoSpace = true;
      throw new Error('etcdserver: mvcc: database space exceeded');
    }

    const reused = Math.min(this.freeBytes, size);
    this.freeBytes -= reused;
    this.currentSizeBytes += size - reused;
    this.history.push({ key, value, revision: ++this.revision });
    return { revision: this.revision };
  }

  /** Deletes succeed even when alarmNoSpace is active. The size of the deletion marker is ignored here. */
  delete(key: string): void {
    if (this.get(key) !== undefined) this.history.push({ key, revision: ++this.revision });
  }

  /** Reads succeed even when alarmNoSpace is active. */
  get(key: string): string | undefined {
    return this.history.findLast((version) => version.key === key)?.value;
  }

  /** Drops the versions that were replaced up to targetRevision. The file keeps its size. */
  compact(targetRevision: number): void {
    if (targetRevision > this.revision) {
      throw new Error('etcdserver: mvcc: required revision is a future revision');
    }
    if (targetRevision <= this.compactedRevision) {
      throw new Error('etcdserver: mvcc: required revision has been compacted');
    }
    this.compactedRevision = targetRevision;

    const latest = new Map<string, number>();
    for (const { key, revision } of this.history) {
      if (revision <= targetRevision) latest.set(key, revision);
    }
    this.history = this.history.filter(({ key, value, revision }) => {
      const isKept =
        revision > targetRevision || (revision === latest.get(key) && value !== undefined);
      if (!isKept) this.freeBytes += utf8ByteLength(value ?? '');
      return isKept;
    });
  }

  /** Returns the free pages to the file system. The alarm stays until somebody disarms it. */
  defrag(): void {
    this.currentSizeBytes -= this.freeBytes;
    this.freeBytes = 0;
    this.alarmNoSpace = false;
  }

  /** The next write raises the alarm again if the database is still too large. */
  disarmAlarm(): void {
    this.alarmNoSpace = false;
  }
}
