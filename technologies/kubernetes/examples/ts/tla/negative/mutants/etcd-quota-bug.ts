// Faithful copy of EtcdMvccEngine from technologies/kubernetes/examples/ts/lib/kubernetes-model.ts
// with one seeded bug: put() skips the quota check and never raises the NOSPACE alarm.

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
  public currentSizeBytes = 0;
  public alarmNoSpace = false;
  private store = new Map<string, { value: string; createRev: number; modRev: number }>();

  constructor(quotaBytes = 2 * 1024 * 1024 * 1024) {
    this.quotaBytes = quotaBytes;
  }

  put(key: string, value: string): { revision: number } {
    // Seeded bug: no alarmNoSpace or quota check before writing.
    this.revision++;
    const prev = this.store.get(key);
    this.currentSizeBytes += utf8ByteLength(value);
    this.store.set(key, {
      value,
      createRev: prev ? prev.createRev : this.revision,
      modRev: this.revision,
    });
    return { revision: this.revision };
  }

  get(key: string): string | undefined {
    return this.store.get(key)?.value;
  }

  compact(targetRevision: number): void {
    if (targetRevision > this.revision) {
      throw new Error('compact revision is in the future');
    }
  }

  defrag(): void {
    this.currentSizeBytes = Math.floor(this.currentSizeBytes * 0.4);
    if (this.currentSizeBytes < this.quotaBytes) {
      this.alarmNoSpace = false;
    }
  }
}
