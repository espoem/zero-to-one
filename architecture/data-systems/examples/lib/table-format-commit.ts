export interface TableVersion {
  version: number;
  files: readonly string[];
}

export interface FileChange {
  add: readonly string[];
  remove: readonly string[];
}

export type CommitResult = 'committed' | 'conflict' | 'gave-up';

/** Holds the pointer to the current version of one table. The swap is the only atomic step. */
export class TableCatalog {
  private current: TableVersion = { version: 0, files: [] };

  load(): TableVersion {
    return this.current;
  }

  swap(expectedVersion: number, next: TableVersion): boolean {
    if (this.current.version !== expectedVersion) return false;
    this.current = next;
    return true;
  }
}

/** The next version, or null if a file that the change replaces is no longer in the table. */
export function applyChange(base: TableVersion, change: FileChange): TableVersion | null {
  if (!change.remove.every((file) => base.files.includes(file))) return null;
  const kept = base.files.filter((file) => !change.remove.includes(file));
  return { version: base.version + 1, files: [...kept, ...change.add] };
}

/** Repeats the change on the newest version, at most `attempts` times, unless it becomes impossible. */
export function commitChange(
  catalog: TableCatalog,
  change: FileChange,
  attempts = 4,
): CommitResult {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const base = catalog.load();
    const next = applyChange(base, change);
    if (next === null) return 'conflict';
    if (catalog.swap(base.version, next)) return 'committed';
  }
  return 'gave-up';
}
