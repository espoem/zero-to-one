/**
 * Log partition simulation.
 */
export interface MessageRecord {
  offset: number;
  key: string;
  payload: string;
}

export class LogPartition {
  readonly records: MessageRecord[] = [];
  highWatermark = 0; // HW

  append(key: string, payload: string): number {
    const offset = this.records.length;
    this.records.push({ offset, key, payload });
    return offset;
  }

  advanceHighWatermark(newHW: number): void {
    this.highWatermark = Math.min(newHW, this.records.length);
  }

  // Mutant bug: allows consumer to read up to uncommitted LEO instead of High Watermark.
  readConsumer(fromOffset: number): MessageRecord[] {
    const safeEnd = this.records.length;
    if (fromOffset >= safeEnd) return [];
    return this.records.slice(fromOffset, safeEnd);
  }

  get LEO(): number {
    return this.records.length;
  }
}

/**
 * Murmur-style simple hash for partition key mapping.
 */
export function hashPartitionKey(key: string, numPartitions: number): number {
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return hash % numPartitions;
}
