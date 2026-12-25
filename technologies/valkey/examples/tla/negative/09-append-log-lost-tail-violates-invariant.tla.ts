// Seeded-bug spec: the mutant loses changes that were made during a rewrite (exit 12).
// Bounds: one counter, at most three changes and two rewrites. Unmodeled: half-written entries at the end of a file, a full disk, and the manifest as a file of its own.
// Implementation: technologies/valkey/examples/lib/09-append-log.ts (AppendLog).
import { AppendLogBug as AppendLog } from './mutants/09-append-log-lost-tail.ts';

let log = new AppendLog();
let changes = 0;
let rewrites = 0;
let synced = 0;
let recovered = true;

export const change = () => {
  if (changes >= 3) return;
  changes += 1;
  log.add('n', 1);
};

export const sync = () => {
  log.sync();
  synced = log.get('n');
};

export const startRewrite = () => {
  if (rewrites >= 2) return;
  rewrites += 1;
  log.startRewrite();
  synced = log.get('n');
};

export const finishRewrite = () => {
  log.finishRewrite();
};

export const crash = () => {
  log.crash();
  recovered = log.get('n') === synced;
};

// Invariant: [Module 09 §4](../../../modules/09-persistence-and-snapshots.md#4-the-append-only-file) — a crash at any moment keeps exactly the synced changes.
export const syncedChangesSurvive = (): boolean => recovered;
