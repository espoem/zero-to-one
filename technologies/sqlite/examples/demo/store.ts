// The database of the server: the log of all changes and the newest version of every note.
import type { DatabaseSync } from 'node:sqlite';
import { decide, type Change, type Entry, type Version } from '../ts/lib/11-sync-log.ts';
import { openDatabase, transaction } from './database.ts';

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS log (
    seq INTEGER PRIMARY KEY,
    device TEXT NOT NULL,
    n INTEGER NOT NULL CHECK (n > 0),
    note TEXT NOT NULL,
    text TEXT,
    base INTEGER NOT NULL,
    target TEXT,
    UNIQUE (device, n)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS version (
    note TEXT PRIMARY KEY,
    seq INTEGER NOT NULL REFERENCES log
  ) STRICT, WITHOUT ROWID;`;

const PAGE = 100;

/** The place up to which a device knows the log, with the change that stood there. */
export interface Position {
  seq: number;
  device: string;
  n: number;
}

export type Reply =
  | { kind: 'entries'; entries: Entry[]; more: boolean }
  | { kind: 'refused'; reason: 'other history' | 'number mismatch' };

export class Store {
  readonly db: DatabaseSync;

  constructor(path: string) {
    this.db = openDatabase(path, SCHEMA);
  }

  /** Accept the changes of a device and return what it does not know yet, in one transaction. */
  sync(changes: readonly Change[], position: Position | null): Reply {
    return transaction(this.db, () => {
      if (position !== null && !this.#knows(position)) {
        return { kind: 'refused', reason: 'other history' };
      }
      // A refused change stops the list. The device finds the reason in the entries that it gets.
      const complete = changes.every((change) => this.#receive(change));
      const entries = this.#after(position?.seq ?? 0);
      if (!complete && entries.length === 0) return { kind: 'refused', reason: 'number mismatch' };
      return { kind: 'entries', entries, more: entries.length === PAGE };
    });
  }

  #knows({ seq, device, n }: Position): boolean {
    const sql = 'SELECT 1 FROM log WHERE seq = ? AND device = ? AND n = ?';
    return this.db.prepare(sql).get(seq, device, n) !== undefined;
  }

  #after(seq: number): Entry[] {
    const sql = 'SELECT * FROM log WHERE seq > ? ORDER BY seq LIMIT ?';
    return this.db.prepare(sql).all(seq, PAGE) as unknown as Entry[];
  }

  #receive(change: Change): boolean {
    const { device, n, note, text, base } = change;
    const last = this.db
      .prepare('SELECT coalesce(max(n), 0) AS n FROM log WHERE device = ?')
      .get(device) as { n: number };
    const stored = this.db
      .prepare('SELECT device, n, note, text, base FROM log WHERE device = ? AND n = ?')
      .get(device, n) as Change | undefined;
    const versionOf = this.db.prepare(
      'SELECT seq, device, text FROM version JOIN log USING (seq) WHERE version.note = ?',
    );
    const decision = decide(
      change,
      last.n,
      stored,
      (id) => versionOf.get(id) as Version | undefined,
    );
    if (decision.kind !== 'accept') return decision.kind === 'duplicate';

    const { lastInsertRowid: seq } = this.db
      .prepare('INSERT INTO log (device, n, note, text, base, target) VALUES (?, ?, ?, ?, ?, ?)')
      .run(device, n, note, text, base, decision.target);
    if (decision.target !== null) {
      this.db
        .prepare(
          `INSERT INTO version (note, seq) VALUES (?, ?)
           ON CONFLICT (note) DO UPDATE SET seq = excluded.seq`,
        )
        .run(decision.target, seq);
    }
    return true;
  }
}
