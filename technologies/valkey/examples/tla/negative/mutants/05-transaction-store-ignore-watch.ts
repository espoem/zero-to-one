// Seeded bug: identical to ../../../lib/05-transaction-store.ts except that exec() ignores changes of watched keys.
export type Command =
  | { readonly name: 'SET'; readonly key: string; readonly value: string }
  | { readonly name: 'INCRBY'; readonly key: string; readonly amount: number };

export type Condition =
  | { readonly kind: 'IFEQ' | 'IFNE'; readonly key: string; readonly value: string }
  | { readonly kind: 'NX' | 'XX'; readonly key: string };

/** One reply for each command. A failed command does not undo or stop the others. */
export type Reply = string | { readonly error: string };

/** A server that remembers for each key how often it was changed. */
export class TransactionStore {
  private readonly values = new Map<string, string>();
  private readonly changes = new Map<string, number>();

  get(key: string): string | undefined {
    return this.values.get(key);
  }

  changesOf(key: string): number {
    return this.changes.get(key) ?? 0;
  }

  run(command: Command): Reply {
    if (command.name === 'SET') return this.write(command.key, command.value, 'OK');
    const present = Number(this.values.get(command.key) ?? '0');
    if (!Number.isInteger(present)) return { error: 'ERR value is not an integer' };
    const next = String(present + command.amount);
    return this.write(command.key, next, next);
  }

  private write(key: string, value: string, reply: string): string {
    this.values.set(key, value);
    this.changes.set(key, this.changesOf(key) + 1);
    return reply;
  }
}

/** What one connection remembers between WATCH and EXEC. */
export class TransactionBug {
  private readonly store: TransactionStore;
  private readonly watched = new Map<string, number>();

  constructor(store: TransactionStore) {
    this.store = store;
  }

  /** The first WATCH of a key counts. */
  watch(key: string): void {
    if (!this.watched.has(key)) this.watched.set(key, this.store.changesOf(key));
  }

  /** Returns null and does nothing if a watched key was changed or a condition does not hold. */
  exec(commands: readonly Command[], conditions: readonly Condition[] = []): Reply[] | null {
    this.watched.clear();
    if (!conditions.every((condition) => this.holds(condition))) return null;
    return commands.map((command) => this.store.run(command));
  }

  private holds(condition: Condition): boolean {
    const present = this.store.get(condition.key);
    if (!('value' in condition)) return (present === undefined) === (condition.kind === 'NX');
    return (present === condition.value) === (condition.kind === 'IFEQ');
  }
}
