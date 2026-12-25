// Seeded bug: identical to ../../../lib/09-append-log.ts except that finishRewrite() also throws away the newest file.
interface Change {
  readonly key: string;
  readonly amount: number;
}

type Counters = Map<string, number>;

const apply = (counters: Counters, { key, amount }: Change): void => {
  counters.set(key, (counters.get(key) ?? 0) + amount);
};

/** Counters that survive a crash: a base file, and files with the changes after it. */
export class AppendLogBug {
  private memory: Counters = new Map();
  private base: Counters = new Map();
  private files: Change[][] = [[]];
  /** Changes that the operating system has, but not yet the disk. */
  private unsynced: Change[] = [];
  private nextBase: Counters | undefined;

  get(key: string): number {
    return this.memory.get(key) ?? 0;
  }

  add(key: string, amount: number): void {
    apply(this.memory, { key, amount });
    this.unsynced.push({ key, amount });
  }

  sync(): void {
    this.files.at(-1)?.push(...this.unsynced);
    this.unsynced = [];
  }

  /** From now on changes go to a new file, and a new base is written in the background. */
  startRewrite(): void {
    this.sync();
    this.files.push([]);
    this.nextBase = new Map(this.memory);
  }

  /** Replaces the old base and the old files in one step. */
  finishRewrite(): void {
    if (this.nextBase === undefined) return;
    this.base = this.nextBase;
    this.files = [[]];
    this.nextBase = undefined;
  }

  /** The power fails. The server starts again with what the disk has. */
  crash(): void {
    this.memory = new Map(this.base);
    for (const change of this.files.flat()) apply(this.memory, change);
    this.unsynced = [];
    this.nextBase = undefined;
  }

  get entries(): number {
    return this.files.flat().length;
  }
}
