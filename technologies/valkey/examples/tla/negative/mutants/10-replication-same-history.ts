// Seeded bug: identical to ../../../lib/10-replication.ts except that promote() keeps the old history.
/** One server. Its data are the list of all writes, so that two servers are easy to compare. */
export class ReplicatedLogBug {
  private readonly backlogLength: number;
  private writes: string[] = [];
  /** Names one history of the data. */
  private history: string;
  /** The history before the promotion, valid only up to this offset. */
  private previous: { readonly history: string; readonly until: number } | undefined;

  constructor(history: string, backlogLength: number) {
    this.history = history;
    this.backlogLength = backlogLength;
  }

  get data(): readonly string[] {
    return this.writes;
  }

  write(value: string): void {
    this.writes.push(value);
  }

  /** Makes a replica the new primary. From here on its data can differ from the old primary. */
  promote(_newHistory: string): void {
    this.previous = { history: this.history, until: this.writes.length };
  }

  /** Brings this server to the state of the primary, if possible only with the missing part. */
  syncFrom(primary: ReplicatedLogBug): 'partial' | 'full' {
    const offset = this.writes.length;
    const partial = primary.canContinue(this.history, offset);
    if (partial) this.writes.push(...primary.writes.slice(offset));
    else this.writes = [...primary.writes];
    this.history = primary.history;
    this.previous = primary.previous;
    return partial ? 'partial' : 'full';
  }

  private canContinue(history: string, offset: number): boolean {
    const known =
      (history === this.history && offset <= this.writes.length) ||
      (history === this.previous?.history && offset <= this.previous.until);
    return known && this.writes.length - offset <= this.backlogLength;
  }
}
