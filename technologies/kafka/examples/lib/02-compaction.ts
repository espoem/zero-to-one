export interface KeyedRecord {
  readonly offset: number;
  readonly key: string;
  /** `null` marks a tombstone: the key is deleted. */
  readonly value: string | null;
  /** Set by the first cleaning pass that keeps a tombstone. */
  readonly deleteHorizon?: number;
}

export interface CleaningOptions {
  /** First offset of the active segment, which is never cleaned. */
  readonly activeBaseOffset: number;
  readonly now: number;
  readonly deleteRetentionMs: number;
}

/** One cleaner pass. Keeps order and offsets; removes only superseded records and old tombstones. */
export function compactLog(
  records: readonly KeyedRecord[],
  { activeBaseOffset, now, deleteRetentionMs }: CleaningOptions,
): KeyedRecord[] {
  const latest = new Map<string, number>();
  for (const { key, offset } of records) {
    if (offset < activeBaseOffset) latest.set(key, offset);
  }

  const kept: KeyedRecord[] = [];
  for (const record of records) {
    if (record.offset >= activeBaseOffset) {
      kept.push(record);
    } else if (latest.get(record.key) !== record.offset) {
      continue;
    } else if (record.value !== null) {
      kept.push(record);
    } else if (record.deleteHorizon === undefined) {
      kept.push({ ...record, deleteHorizon: now + deleteRetentionMs });
    } else if (now < record.deleteHorizon) {
      kept.push(record);
    }
  }
  return kept;
}
