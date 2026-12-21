// Faithful copy of LogRecord/utf8ByteLength/SegmentedCommitLog from architecture/system-design/examples/lib/message-queue-models.ts
// with one seeded bug: append() never increments nextOffset.

export interface LogRecord {
  readonly offset: number;
  readonly timestampMs: number;
  readonly key: string | null;
  readonly payload: string;
  readonly byteSize: number;
  readonly leaderEpoch: number;
}

interface SparseIndexEntry {
  readonly offset: number;
  readonly recordIndex: number;
}

interface LogSegment {
  readonly baseOffset: number;
  readonly createdAtMs: number;
  readonly records: LogRecord[];
  readonly sparseIndex: SparseIndexEntry[];
  bytes: number;
  bytesSinceLastIndex: number;
  closed: boolean;
}

export interface LookupResult {
  readonly record: LogRecord | null;
  readonly indexProbes: number;
  readonly linearScans: number;
}

/** Portable UTF-8 byte length (equivalent to Buffer.byteLength(text, 'utf8') without Node host globals). */
function utf8ByteLength(text: string): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x800) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4;
        i += 1;
      } else {
        bytes += 3;
      }
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

/**
 * Append-only segmented commit log modeled on Kafka's `.log` + sparse `.index` files.
 * Rolls over to a fresh segment when `maxSegmentBytes` is exceeded and drops expired
 * segments in O(1) per segment without random per-record deletes.
 */
export class SegmentedCommitLog {
  private readonly maxSegmentBytes: number;
  private readonly indexIntervalBytes: number;
  private readonly segments: LogSegment[] = [];
  private nextOffset = 0;

  constructor(options: { maxSegmentBytes: number; indexIntervalBytes: number }) {
    if (options.maxSegmentBytes <= 0 || options.indexIntervalBytes <= 0) {
      throw new RangeError('Segment and index interval sizes must be positive');
    }
    this.maxSegmentBytes = options.maxSegmentBytes;
    this.indexIntervalBytes = options.indexIntervalBytes;
  }

  append(key: string | null, payload: string, timestampMs: number, leaderEpoch = 0): LogRecord {
    const byteSize = utf8ByteLength(payload) + (key ? utf8ByteLength(key) : 0) + 32;
    let active = this.segments.at(-1);

    if (!active || active.bytes + byteSize > this.maxSegmentBytes) {
      if (active) active.closed = true;
      active = {
        baseOffset: this.nextOffset,
        createdAtMs: timestampMs,
        records: [],
        sparseIndex: [],
        bytes: 0,
        bytesSinceLastIndex: this.indexIntervalBytes,
        closed: false,
      };
      this.segments.push(active);
    }

    const record: LogRecord = {
      offset: this.nextOffset, // Seeded bug: never advances nextOffset.
      timestampMs,
      key,
      payload,
      byteSize,
      leaderEpoch,
    };

    const recordIndex = active.records.length;
    if (active.bytesSinceLastIndex >= this.indexIntervalBytes || recordIndex === 0) {
      active.sparseIndex.push({ offset: record.offset, recordIndex });
      active.bytesSinceLastIndex = 0;
    }

    active.records.push(record);
    active.bytes += byteSize;
    active.bytesSinceLastIndex += byteSize;
    return record;
  }

  /**
   * Binary-searches segments by baseOffset, then binary-searches the segment's sparse
   * offset index, and finally scans forward only within one index interval.
   */
  readByOffset(targetOffset: number): LookupResult {
    const firstSegment = this.segments[0];
    if (!firstSegment || targetOffset < firstSegment.baseOffset) {
      return { record: null, indexProbes: 0, linearScans: 0 };
    }

    // Binary search for the segment whose baseOffset <= targetOffset
    let segLo = 0;
    let segHi = this.segments.length - 1;
    let segIdx = 0;
    while (segLo <= segHi) {
      const mid = (segLo + segHi) >>> 1;
      const midSeg = this.segments[mid];
      if (midSeg && midSeg.baseOffset <= targetOffset) {
        segIdx = mid;
        segLo = mid + 1;
      } else {
        segHi = mid - 1;
      }
    }

    const segment = this.segments[segIdx];
    if (!segment) {
      return { record: null, indexProbes: 0, linearScans: 0 };
    }

    let lo = 0;
    let hi = segment.sparseIndex.length - 1;
    let startRecordIdx = 0;
    let indexProbes = 0;

    while (lo <= hi) {
      indexProbes++;
      const mid = (lo + hi) >>> 1;
      const idxEntry = segment.sparseIndex[mid];
      if (idxEntry && idxEntry.offset <= targetOffset) {
        startRecordIdx = idxEntry.recordIndex;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }

    let linearScans = 0;
    for (let i = startRecordIdx; i < segment.records.length; i++) {
      linearScans++;
      const rec = segment.records[i];
      if (!rec) break;
      if (rec.offset === targetOffset) {
        return { record: rec, indexProbes, linearScans };
      }
      if (rec.offset > targetOffset) break;
    }
    return { record: null, indexProbes, linearScans };
  }

  /**
   * Drops closed segments whose newest record is older than `cutoffMs` in O(expiredSegments).
   * Never drops the active writable segment.
   */
  truncateExpiredSegments(cutoffMs: number): number {
    let removed = 0;
    while (this.segments.length > 1) {
      const oldest = this.segments[0];
      if (!oldest || !oldest.closed) break;
      const newestInSeg = oldest.records.at(-1)?.timestampMs ?? oldest.createdAtMs;
      if (newestInSeg < cutoffMs) {
        this.segments.shift();
        removed++;
      } else {
        break;
      }
    }
    return removed;
  }

  get segmentCount(): number {
    return this.segments.length;
  }

  get logEndOffset(): number {
    return this.nextOffset;
  }
}
