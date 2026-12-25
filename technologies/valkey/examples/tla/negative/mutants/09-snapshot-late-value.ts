// Seeded bug: identical to ../../../lib/09-snapshot.ts except that set() does not save the old value first.
/** A store that can write a snapshot of one moment while clients go on writing. */
export class SnapshotStoreBug {
  private readonly values = new Map<string, string>();
  /** Keys that existed at the start of the snapshot and are not saved yet. */
  private waiting = new Set<string>();
  private saved = new Map<string, string>();

  get(key: string): string | undefined {
    return this.values.get(key);
  }

  set(key: string, value: string): void {
    this.values.set(key, value);
  }

  delete(key: string): void {
    this.save(key);
    this.values.delete(key);
  }

  startSnapshot(): void {
    this.waiting = new Set(this.values.keys());
    this.saved = new Map();
  }

  /** Saves the next key. The background thread calls this until nothing is left. */
  saveNext(): boolean {
    const [next] = this.waiting;
    if (next !== undefined) this.save(next);
    return this.waiting.size > 0;
  }

  /** The finished snapshot, or undefined while keys are missing. */
  get snapshot(): ReadonlyMap<string, string> | undefined {
    return this.waiting.size === 0 ? this.saved : undefined;
  }

  /** Must run before each change, so that the snapshot gets the old value. */
  private save(key: string): void {
    const value = this.values.get(key);
    if (this.waiting.delete(key) && value !== undefined) this.saved.set(key, value);
  }
}
