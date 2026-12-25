/** Counts the keys of one partition and survives the loss of its machine. */
export class CountingTaskEarlyChangelog {
  private readonly input: readonly string[];
  // These two survive a crash, because Kafka stores them.
  private changelog: (readonly [string, number])[] = [];
  private committedOffset = 0;
  // These three are lost.
  private store = new Map<string, number>();
  private unsent: (readonly [string, number])[] = [];
  private position = 0;

  constructor(input: readonly string[]) {
    this.input = input;
  }

  get offset(): number {
    return this.position;
  }

  count(key: string): number {
    return this.store.get(key) ?? 0;
  }

  /** Processes the next record. Returns false at the end of the input. */
  process(): boolean {
    const key = this.input[this.position];
    if (key === undefined) return false;
    const count = this.count(key) + 1;
    this.store.set(key, count);
    this.changelog = [...this.changelog, [key, count]];
    this.position += 1;
    return true;
  }

  /** Stores the state changes and the input offset in one transaction. */
  commit(): void {
    this.changelog = [...this.changelog, ...this.unsent];
    this.unsent = [];
    this.committedOffset = this.position;
  }

  /** Starts again on an empty machine: rebuilds the state and goes back to the committed offset. */
  restart(): void {
    this.store = new Map(this.changelog);
    this.unsent = [];
    this.position = this.committedOffset;
  }
}
