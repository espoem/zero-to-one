// Seeded-bug spec: mutant ignores the bookmark and reads the lagging replica, so sessionReadIsReadYourWrites fails (exit 12).
// Bounds: one key, values 'active'|'paused', three writes/bookmark reads/syncs at most 5 actions, one lagging replica.
// Unmodeled: SQL statement execution, batch transactions, WAL frame ordering, Time Travel retention, and multi-replica regions.
// Implementation: technologies/cloudflare/examples/lib/edge-models.ts (D1DatabaseWithSessions, D1ReplicaNode).
import { D1DatabaseWithSessions } from './mutants/07-d1-session-bug.ts';

let db = new D1DatabaseWithSessions();
let replica = db.createReplica();
let latestData = 'unset';
let latestVersion = 0;
let bookmark = '';
let steps = 0;
let violation = false;

export const writePrimary = (data: 'active' | 'paused') => {
  if (steps >= 5) return;
  const result = db.write('tenant', data);
  latestData = data;
  latestVersion = result.record.version;
  bookmark = result.bookmark;
  steps += 1;
};

export const readWithBookmark = () => {
  if (steps >= 5) return;
  const token = bookmark === '' ? undefined : bookmark;
  const result = db.sessionRead(replica, 'tenant', token);
  if (latestData === 'unset') {
    if (result.record !== undefined) violation = true;
  } else if (result.record?.data !== latestData) {
    violation = true;
  }
  if (replica.currentVersion < latestVersion && result.source !== 'primary') violation = true;
  steps += 1;
};

export const syncReplica = () => {
  if (steps >= 5) return;
  const records =
    latestData === 'unset' ? [] : [{ id: 'tenant', data: latestData, version: latestVersion }];
  replica.syncFromPrimary(records, latestVersion);
  steps += 1;
};

// Invariant: [Module 07 §2](../../../modules/07-d1-sql-and-hyperdrive.md#2-replication-lag-and-the-sessions-api) — a bookmark-bearing read never returns stale data: a lagging replica request is served from the primary, and a caught-up replica returns the latest committed value.
export const sessionReadIsReadYourWrites = (): boolean => !violation;
