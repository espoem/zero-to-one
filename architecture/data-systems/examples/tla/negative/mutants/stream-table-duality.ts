export interface StreamEvent {
  offset: number;
  key: string;
  value: string | null; // null represents a deletion tombstone
  timestamp: number;
}

export class StreamTableEngine {
  events: StreamEvent[] = [];
  private currentOffset = 0;

  append(key: string, value: string | null, timestamp = Date.now()): StreamEvent {
    const event: StreamEvent = {
      offset: this.currentOffset++,
      key,
      value,
      timestamp,
    };
    this.events.push(event);
    return event;
  }

  // Stream -> Table: Fold stream into state table (KTable)
  materializeTable(): Map<string, string> {
    const table = new Map<string, string>();
    for (const event of this.events) {
      if (event.value === null) {
        table.delete(event.key); // Tombstone deletes row
      } else {
        table.set(event.key, event.value);
      }
    }
    return table;
  }

  // Log Compaction: Retain only the latest event for each key
  compactLog(): StreamEvent[] {
    const latestPerKey = new Map<string, StreamEvent>();

    // Scan stream and retain latest offset per key
    for (const event of this.events) {
      // Seeded bug: keep earliest offset instead of latest per key
      if (!latestPerKey.has(event.key)) latestPerKey.set(event.key, event);
    }

    // In a compacted log, tombstones are kept temporarily until all consumers advance,
    // then discarded during clean-up. Here we simulate cleaned log:
    const compacted: StreamEvent[] = [];
    for (const event of latestPerKey.values()) {
      if (event.value !== null) {
        compacted.push(event);
      }
    }

    return compacted.sort((a, b) => a.offset - b.offset);
  }
}
