// Seeded-bug spec: the mutant hands over the old copy and loses writes made during the migration (exit 12).
// Bounds: one slot, two servers, one client, at most three writes and two migrations. Unmodeled: a server that dies during a migration, replicas, and the short pause of writes at the end.
// Implementation: technologies/valkey/examples/lib/11-slot-routing.ts (SlotServers, ClusterClient).
import {
  ClusterClientBug as ClusterClient,
  SlotServersBug as SlotServers,
} from './mutants/11-slot-routing-stale-copy.ts';

let servers = new SlotServers();
servers.assign(0, 0);
let client = new ClusterClient(servers, 0);
let writes = 0;
let migrations = 0;

export const write = () => {
  if (writes >= 3) return;
  writes += 1;
  client.write(0, 'w');
};

export const start = (to: 0 | 1) => {
  if (migrations >= 2) return;
  migrations += 1;
  servers.startMigration(0, to);
};

export const finish = () => {
  servers.finishMigration(0);
};

export const cancel = () => {
  servers.cancelMigration(0);
};

// Invariant: [Module 11 §4](../../../modules/11-cluster.md#4-moving-slots) — the owner of a slot has every confirmed write exactly once.
export const ownerHasEveryWrite = (): boolean => servers.dataOf(0).length === writes;
