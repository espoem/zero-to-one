import { sql, type SQL } from 'drizzle-orm';
import type { Database } from './08-bookings.ts';

const lockNumber = 80_08;

/** Runs all steps that are not in the table `schema_steps`. Safe if several processes start at once. */
export async function migrate(database: Database, steps: readonly SQL[]): Promise<number> {
  return database.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${lockNumber})`);
    await tx.execute(sql`CREATE TABLE IF NOT EXISTS schema_steps (step integer PRIMARY KEY)`);
    const done = await tx.$count(sql`schema_steps`);
    for (const [index, step] of steps.entries()) {
      if (index < done) continue;
      await tx.execute(step);
      await tx.execute(sql`INSERT INTO schema_steps VALUES (${index})`);
    }
    return steps.length - done;
  });
}
