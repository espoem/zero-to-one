// The database of one device. Reading and writing never need the network.
import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { sameChange, type Change, type Entry } from '../ts/lib/11-sync-log.ts';
import { openDatabase, transaction } from './database.ts';
import type { Position } from './store.ts';

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS self (
    one INTEGER PRIMARY KEY CHECK (one = 1),
    device TEXT NOT NULL,
    last INTEGER NOT NULL,
    position TEXT CHECK (json_valid(position))
  ) STRICT;
  CREATE TABLE IF NOT EXISTS confirmed (
    note TEXT PRIMARY KEY,
    text TEXT,
    seq INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS pending (
    n INTEGER PRIMARY KEY,
    note TEXT NOT NULL,
    text TEXT,
    base INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS pending_note ON pending (note, n);
  -- What the user sees. With max(n), SQLite takes text from the row that has the highest n.
  CREATE VIEW IF NOT EXISTS visible AS
    WITH newest AS (SELECT note, text, max(n) FROM pending GROUP BY note)
    SELECT note, text FROM newest WHERE text IS NOT NULL
    UNION ALL
    SELECT note, text FROM confirmed
    WHERE text IS NOT NULL AND note NOT IN (SELECT note FROM newest);`;

const BATCH = 100;
// A control character takes 6 bytes in JSON, so one request stays below the 1 MiB that the server accepts.
const MAX_BYTES = 100_000;

interface Self {
  device: string;
  last: number;
  position: Position | null;
}

export class Device {
  readonly db: DatabaseSync;

  constructor(path: string) {
    this.db = openDatabase(path, SCHEMA);
    this.db.prepare('INSERT OR IGNORE INTO self VALUES (1, ?, 0, NULL)').run(randomUUID());
  }

  get self(): Self {
    const row = this.db.prepare('SELECT device, last, position FROM self').get() as {
      device: string;
      last: number;
      position: string | null;
    };
    return {
      ...row,
      position: row.position === null ? null : (JSON.parse(row.position) as Position),
    };
  }

  notes(): { note: string; text: string }[] {
    const sql = 'SELECT note, text FROM visible ORDER BY note';
    return this.db.prepare(sql).all() as { note: string; text: string }[];
  }

  /** Create, change or (with null) delete a note. */
  write(note: string, text: string | null): void {
    // The server refuses such a change, and it would then block all later ones.
    if (note === '') throw new Error('a note needs a name');
    if (Buffer.byteLength(note + (text ?? '')) > MAX_BYTES) {
      throw new Error(`a note has at most ${MAX_BYTES} bytes`);
    }
    transaction(this.db, () => {
      this.db.exec('UPDATE self SET last = last + 1');
      // A second offline edit continues the first one, so it keeps the base of the first one.
      this.db
        .prepare(
          `INSERT INTO pending (n, note, text, base) SELECT last, :note, :text, coalesce(
             (SELECT base FROM pending WHERE note = :note ORDER BY n DESC LIMIT 1),
             (SELECT seq FROM confirmed WHERE note = :note), 0) FROM self`,
        )
        .run({ note, text });
    });
  }

  /** The oldest pending changes that fit into one request. */
  pending(): Change[] {
    const sql = `
      SELECT device, n, note, text, base
      FROM (SELECT *, sum(octet_length(note || coalesce(text, ''))) OVER (ORDER BY n) AS bytes
            FROM pending), self
      WHERE bytes <= ? ORDER BY n LIMIT ?`;
    return this.db.prepare(sql).all(MAX_BYTES, BATCH) as unknown as Change[];
  }

  /** Apply entries from the log. An entry that the device already knows is skipped. */
  apply(entries: readonly Entry[]): void {
    transaction(this.db, () => {
      for (const entry of entries) {
        const { device, last, position } = this.self;
        const known = position?.seq ?? 0;
        if (entry.seq <= known) continue;
        if (entry.seq !== known + 1) throw new Error(`the log has a gap after ${known}`);
        if (entry.device === device && !this.#confirm(entry, last)) this.#takeNewName();
        if (entry.target !== null) {
          this.db
            .prepare('INSERT OR REPLACE INTO confirmed (note, text, seq) VALUES (?, ?, ?)')
            .run(entry.target, entry.text, entry.seq);
        }
        const now: Position = { seq: entry.seq, device: entry.device, n: entry.n };
        this.db.prepare('UPDATE self SET position = ?').run(JSON.stringify(now));
      }
    });
  }

  /** Drop the pending change that this entry confirms. False if this device never made the change. */
  #confirm(entry: Entry, last: number): boolean {
    const own = this.db
      .prepare('SELECT device, n, note, text, base FROM pending, self WHERE n = ?')
      .get(entry.n) as Change | undefined;
    if (own === undefined || entry.n > last || !sameChange(own, entry)) return false;
    this.db.prepare('DELETE FROM pending WHERE n = ?').run(entry.n);
    return true;
  }

  /** Another copy of this file uses the same name. Continue under a new one and count again from 1. */
  #takeNewName(): void {
    this.db.exec(`
      CREATE TEMP TABLE renumbered AS
        SELECT row_number() OVER (ORDER BY n) AS n, note, text, base FROM pending;
      DELETE FROM pending;
      INSERT INTO pending SELECT * FROM renumbered;
      DROP TABLE renumbered;`);
    this.db
      .prepare('UPDATE self SET device = ?, last = (SELECT count(*) FROM pending)')
      .run(randomUUID());
  }
}
