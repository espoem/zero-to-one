export interface StoredRecord {
  readonly offset: number;
  readonly value: string;
}

/** One partition: retained records plus the two offsets that bound them. */
export interface PartitionLog {
  /** Offset of the oldest retained record. */
  readonly startOffset: number;
  /** Offset the next appended record will receive. */
  readonly endOffset: number;
  readonly records: readonly StoredRecord[];
}

export const emptyLog: PartitionLog = { startOffset: 0, endOffset: 0, records: [] };

export function appendRecord(log: PartitionLog, value: string): PartitionLog {
  return {
    ...log,
    endOffset: log.endOffset + 1,
    records: [...log.records, { offset: log.endOffset, value }],
  };
}

/** Removes the oldest records. Offsets are never reused, so `endOffset` does not change. */
export function deleteBefore(log: PartitionLog, offset: number): PartitionLog {
  const startOffset = Math.min(Math.max(offset, log.startOffset), log.endOffset);
  return { ...log, startOffset, records: log.records.filter((r) => r.offset >= startOffset) };
}

export type FetchResult =
  | { readonly kind: 'records'; readonly records: readonly StoredRecord[]; readonly next: number }
  | { readonly kind: 'offset-out-of-range' };

/** Reads without changing the log. The caller keeps its own position. */
export function fetchRecords(log: PartitionLog, position: number, max: number): FetchResult {
  if (position < log.startOffset || position > log.endOffset) {
    return { kind: 'offset-out-of-range' };
  }
  const records = log.records.filter((r) => r.offset >= position).slice(0, max);
  return { kind: 'records', records, next: (records.at(-1)?.offset ?? position - 1) + 1 };
}
