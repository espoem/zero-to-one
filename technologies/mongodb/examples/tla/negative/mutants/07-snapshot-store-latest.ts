// Seeded bug: identical to ../../../lib/07-snapshot-store.ts except that read() takes the newest version instead of the snapshot.
interface Version {
  readonly value: number;
  readonly time: number;
}

interface Transaction {
  /** The transaction sees the versions up to this time. */
  readonly start: number;
  readonly writes: Readonly<Record<string, number>>;
}

export class WriteConflict extends Error {}

/** Keeps several versions of each value, so that readers and writers do not wait for each other. */
export class SnapshotStoreBug {
  private time = 0;
  private versions: Readonly<Record<string, readonly Version[]>> = {};
  private open: Readonly<Record<string, Transaction>> = {};

  /** The value for a reader outside of all transactions. */
  committed(key: string): number | undefined {
    return this.versions[key]?.at(-1)?.value;
  }

  begin(id: string): void {
    this.open = { ...this.open, [id]: { start: this.time, writes: {} } };
  }

  isOpen(id: string): boolean {
    return id in this.open;
  }

  /** Reads the own write, or the newest version from before the start. */
  read(id: string, key: string): number | undefined {
    const { start, writes } = this.transaction(id);
    if (key in writes) return writes[key];
    const visible = (this.versions[key] ?? []).filter(
      (version) => version.time <= start + this.time,
    );
    return visible.at(-1)?.value;
  }

  /** The first writer wins. The second one is aborted at once and must start again. */
  write(id: string, key: string, value: number): void {
    const { start, writes } = this.transaction(id);
    const newest = this.versions[key]?.at(-1)?.time ?? 0;
    const others = Object.keys(this.open).filter((other) => other !== id);
    if (newest > start || others.some((other) => key in this.transaction(other).writes)) {
      this.abort(id);
      throw new WriteConflict(`${key} was changed by another transaction`);
    }
    this.open = { ...this.open, [id]: { start, writes: { ...writes, [key]: value } } };
  }

  commit(id: string): void {
    const { writes } = this.transaction(id);
    this.time += 1;
    for (const [key, value] of Object.entries(writes)) {
      // invariant: the versions of a key are sorted by time, and no time appears twice
      const versions = [...(this.versions[key] ?? []), { value, time: this.time }];
      this.versions = { ...this.versions, [key]: versions };
    }
    this.abort(id);
  }

  /** Forgets the transaction and everything that it wrote. */
  abort(id: string): void {
    this.open = Object.fromEntries(Object.entries(this.open).filter(([other]) => other !== id));
  }

  private transaction(id: string): Transaction {
    const transaction = this.open[id];
    if (transaction === undefined) throw new Error(`no transaction ${id}`);
    return transaction;
  }
}
