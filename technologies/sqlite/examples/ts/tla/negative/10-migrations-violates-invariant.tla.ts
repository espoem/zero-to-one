// Seeded-bug spec: the mutant keeps a version bump after a failed migration, violating versionMatchesSchema (exit 12).
// Bounds: 2 workers ('p1', 'p2'), target schema version 2, migration outcome in {true, false}, at most 5 actions per run.
// Unmodeled: real DDL statements, foreign_key_check, 12-step table rebuilds, and concurrent processes outside one write lock.
// Implementation: technologies/sqlite/examples/ts/lib/10-migration-state.ts (MigrationState).
import { MigrationStateBug as MigrationState } from './mutants/10-migration-state-bug.ts';

let state = new MigrationState(2);
let steps = 0;

export const beginImmediate = (worker: 'p1' | 'p2') => {
  if (steps >= 5) return;
  state.beginImmediate(worker);
  steps += 1;
};

export const runMigration = (worker: 'p1' | 'p2', succeeds: boolean) => {
  if (steps >= 5) return;
  state.runMigration(worker, succeeds);
  steps += 1;
};

// Invariant: [Module 10 §5](../../../../modules/10-durability-backup-and-operations.md#5-schema-migrations-with-user_version) — user_version advances only together with a committed migration, so a failed migration leaves the version unchanged.
export const versionMatchesSchema = (): boolean => state.versionMatchesSchema();
