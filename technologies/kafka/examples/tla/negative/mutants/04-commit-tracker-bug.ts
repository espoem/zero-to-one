// Seeded bug: identical to ../../../lib/04-commit-tracker.ts except that finish() commits the highest finished offset.
/**
 * Finds the offset that is safe to commit when records of one partition finish out of order.
 * `position` is the next offset to commit: every record below it has been handled.
 */
export class CommitTrackerBug {
  private readonly pending: { readonly offset: number; done: boolean }[] = [];
  private committable: number;

  constructor(position: number) {
    this.committable = position;
  }

  get position(): number {
    return this.committable;
  }

  /** Call in offset order when a record is handed to a worker. Offsets may have gaps. */
  start(offset: number): void {
    const last = this.pending.at(-1)?.offset ?? this.committable - 1;
    if (offset <= last) throw new RangeError(`offset ${offset} is not after ${last}`);
    this.pending.push({ offset, done: false });
  }

  finish(offset: number): void {
    const record = this.pending.find((r) => r.offset === offset);
    if (!record) throw new RangeError(`offset ${offset} is not in progress`);
    record.done = true;
    // Seeded bug: ignores earlier records that are still running.
    this.committable = Math.max(this.committable, offset + 1);
  }
}
