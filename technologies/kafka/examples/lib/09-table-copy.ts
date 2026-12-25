/** Debezium sends this text for a large PostgreSQL value that the update did not change. */
export const UNAVAILABLE = '__debezium_unavailable_value';

export type Row = Readonly<Record<string, string | number | null>>;

export interface ChangeEvent {
  readonly key: string;
  /** Position in the database log. */
  readonly lsn: number;
  /** Null means that the row was deleted. */
  readonly after: Row | null;
}

/** Copies a table from change events that may arrive more than once. */
export class TableCopy {
  private readonly entries = new Map<string, { lsn: number; row: Row | null }>();

  /** Returns false if this change or a newer one of the same row was applied before. */
  apply({ key, lsn, after }: ChangeEvent): boolean {
    const known = this.entries.get(key);
    if (known && lsn <= known.lsn) return false;
    this.entries.set(key, { lsn, row: after && complete(after, known?.row) });
    return true;
  }

  get(key: string): Row | undefined {
    return this.entries.get(key)?.row ?? undefined;
  }
}

function complete(after: Row, before: Row | null | undefined): Row {
  return Object.fromEntries(
    Object.entries(after).map(([column, value]) => {
      if (value !== UNAVAILABLE) return [column, value];
      const old = before?.[column];
      if (old === undefined) throw new Error(`the old value of ${column} is not known`);
      return [column, old];
    }),
  );
}
