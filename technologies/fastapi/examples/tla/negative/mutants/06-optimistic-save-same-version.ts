// Seeded bug: identical to ../../../lib/06-optimistic-save.ts except that the version stays the same after a change.
/** A stored value and the number of times it has changed. */
export interface Row<T> {
  readonly version: number;
  readonly value: T;
}

/** Stores a new value if nobody has changed the row since `seen` was read. */
export function save<T>(stored: Row<T>, seen: Row<T>, value: T): Row<T> | 'conflict' {
  if (stored.version !== seen.version) return 'conflict';
  return { version: stored.version, value };
}

/** The storage: `write` compares and stores in one step, as `UPDATE … WHERE version = …` does. */
export interface Store<T> {
  read(): Promise<Row<T>>;
  write(seen: Row<T>, value: T): Promise<Row<T> | 'conflict'>;
}

/** Applies a change to the newest value. After a conflict it reads again and repeats the change. */
export async function change<T>(
  store: Store<T>,
  apply: (value: T) => T,
  attempts: number,
): Promise<Row<T> | 'conflict'> {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const seen = await store.read();
    const result = await store.write(seen, apply(seen.value));
    if (result !== 'conflict') return result;
  }
  return 'conflict';
}
