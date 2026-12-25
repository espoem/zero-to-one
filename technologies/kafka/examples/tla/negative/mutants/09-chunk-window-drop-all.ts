export type TableLogEntry =
  | { readonly type: 'low' | 'high' }
  | { readonly type: 'change'; readonly key: string; readonly row: string | null };

export interface RowEvent {
  readonly key: string;
  /** Null means that the row was deleted. */
  readonly row: string | null;
  readonly fromSnapshot: boolean;
}

/** Merges one chunk of a table with the changes that happen while the chunk is read. */
export class ChunkWindowDropAll {
  private changed: Set<string> | undefined;
  private chunk: ReadonlyMap<string, string> | undefined;

  /** Takes the rows that were selected after the low and before the high watermark. */
  load(chunk: ReadonlyMap<string, string>): void {
    this.chunk = chunk;
  }

  /** Handles the next entry of the database log and returns the events to send. */
  read(entry: TableLogEntry): RowEvent[] {
    if (entry.type === 'change') {
      this.changed?.add(entry.key);
      return [{ key: entry.key, row: entry.row, fromSnapshot: false }];
    }
    if (entry.type === 'low') {
      this.changed = new Set();
      return [];
    }
    const changed = this.changed;
    const chunk = this.chunk;
    if (!changed || !chunk) throw new Error('high watermark without a chunk');
    this.changed = undefined;
    this.chunk = undefined;
    // Seeded bug: one changed row costs the whole chunk.
    if (changed.size > 0) return [];
    return [...chunk]
      .filter(([key]) => !changed.has(key))
      .map(([key, row]) => ({ key, row, fromSnapshot: true }));
  }
}
