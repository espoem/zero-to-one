// Seeded bug: identical to ../../../lib/06-transactional-log.ts except that the reader runs past open transactions.
export type Entry =
  | { readonly kind: 'data'; readonly producer: number | null; readonly value: string }
  | { readonly kind: 'commit' | 'abort'; readonly producer: number };

export interface ReadResult {
  readonly values: string[];
  /** Where the next read starts. */
  readonly position: number;
}

/** One partition that holds plain and transactional records. Producer epochs fence old instances. */
export class TransactionalLogNoStableOffset {
  readonly entries: Entry[] = [];
  private readonly epochs = new Map<number, number>();
  /** First offset of the open transaction of each producer. */
  private readonly open = new Map<number, number>();

  /** Starts a producer instance: ends the transaction its predecessor left open and fences it. */
  init(producer: number): number {
    const epoch = (this.epochs.get(producer) ?? -1) + 1;
    this.epochs.set(producer, epoch);
    if (this.open.has(producer)) this.end(producer, epoch, 'abort');
    return epoch;
  }

  append(value: string): void {
    this.entries.push({ kind: 'data', producer: null, value });
  }

  appendInTransaction(producer: number, epoch: number, value: string): void {
    this.checkEpoch(producer, epoch);
    if (!this.open.has(producer)) this.open.set(producer, this.entries.length);
    this.entries.push({ kind: 'data', producer, value });
  }

  /** Writes the marker that decides the fate of all records of the open transaction. */
  end(producer: number, epoch: number, result: 'commit' | 'abort'): void {
    this.checkEpoch(producer, epoch);
    if (!this.open.delete(producer)) throw new Error('no open transaction');
    this.entries.push({ kind: result, producer });
  }

  /** Every transaction with a record below this offset has ended. */
  get lastStableOffset(): number {
    // Seeded bug: open transactions are ignored.
    return this.entries.length;
  }

  readUncommitted(from: number): ReadResult {
    const values = this.entries
      .slice(from)
      .flatMap((entry) => (entry.kind === 'data' ? [entry.value] : []));
    return { values, position: this.entries.length };
  }

  readCommitted(from: number): ReadResult {
    const end = this.lastStableOffset;
    const values: string[] = [];
    for (let offset = from; offset < end; offset += 1) {
      const entry = this.entries[offset]!;
      if (entry.kind !== 'data') continue;
      if (entry.producer === null || this.outcome(entry.producer, offset) === 'commit') {
        values.push(entry.value);
      }
    }
    return { values, position: Math.max(from, end) };
  }

  /** The next marker of the same producer decides. Kafka keeps an index of aborted transactions. */
  private outcome(producer: number, offset: number): 'commit' | 'abort' | 'open' {
    for (let next = offset + 1; next < this.entries.length; next += 1) {
      const entry = this.entries[next]!;
      if (entry.producer === producer && entry.kind !== 'data') return entry.kind;
    }
    return 'open';
  }

  private checkEpoch(producer: number, epoch: number): void {
    if (this.epochs.get(producer) !== epoch) throw new Error(`producer ${producer} is fenced`);
  }
}
