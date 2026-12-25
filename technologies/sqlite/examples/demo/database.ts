// Settings and helpers that the server and the devices share.
import { DatabaseSync } from 'node:sqlite';

export function openDatabase(path: string, schema: string): DatabaseSync {
  const db = new DatabaseSync(path, { timeout: 5000 });
  // FULL: a confirmed change must survive a power cut. NORMAL could lose the last commits,
  // and a device would then use a number for the second time.
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA fullfsync = ON');
  transaction(db, () => db.exec(schema));
  return db;
}

/** Run fn in BEGIN IMMEDIATE, so that nobody else writes between its reads and its writes. */
export function transaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK');
    throw error;
  }
}
