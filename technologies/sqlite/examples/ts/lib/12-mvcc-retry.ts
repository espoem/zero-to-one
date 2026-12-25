// Retry loop for Turso's optimistic transactions (Module 12 § 3.2).
import type { Database } from '@tursodatabase/database';

const RETRYABLE = /conflict|busy/i;

/**
 * Run fn inside BEGIN CONCURRENT ... COMMIT and repeat the whole transaction after a conflict.
 * fn must have no effect outside the database, because it can run more than once.
 */
export async function concurrentTx<T>(
  db: Database,
  fn: (db: Database) => Promise<T>,
  attempts = 5,
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      await db.exec('BEGIN CONCURRENT');
      const result = await fn(db);
      await db.exec('COMMIT');
      return result;
    } catch (e) {
      // A conflict has already ended the transaction; any other error leaves it open.
      if (db.inTransaction) await db.exec('ROLLBACK');
      if (!RETRYABLE.test(String(e)) || attempt >= attempts) throw e;
      const cap = Math.min(100, 10 * 2 ** attempt);
      await new Promise((resolve) => setTimeout(resolve, Math.random() * cap));
    }
  }
}
