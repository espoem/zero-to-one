// Seeded-bug spec: mutant copy differs by one seeded bug; expected exit 12 (-violates-invariant).
// Bounds: 4-node fleet with 2 nodes per shard, 3 fixture tenants (a, b, c), at most 3 assign transitions.
// Unmodeled: fleets larger than 4 nodes (100-node blast-radius statistics are unit tested), hash collisions across arbitrary tenant names, and runtime routing latency.
// Implementation: technologies/aws/examples/lib/13-shuffle-sharding.ts (ShuffleShardingRouter).
import { ShuffleShardingRouter } from './mutants/13-shuffle-sharding-bug.ts';

type Tenant = 'a' | 'b' | 'c';

let router = new ShuffleShardingRouter(4, 2);
let lastTenant: Tenant = 'a';
let steps: 0 | 1 | 2 | 3 = 0;

export const assign = (tenant: Tenant) => {
  if (steps >= 3) return;
  lastTenant = tenant;
  steps = (steps + 1) as 0 | 1 | 2 | 3;
};

// Invariant: [Module 13 §4](../../../modules/13-resilience-dr-and-migration.md#4-shuffle-sharding-mathematical-blast-radius-containment)
// Every tenant receives a deterministic, sorted shard of 2 distinct nodes; poison-pill crashes hit exactly that shard, and only tenants with the identical shard suffer a full outage.
export const shardAssignmentContainment = (): boolean => {
  const shardA = router.assignTenant('a');
  const shardB = router.assignTenant('b');
  const shardC = router.assignTenant('c');
  for (const shard of [shardA, shardB, shardC]) {
    if (shard.length !== 2) return false;
    if (new Set(shard).size !== 2) return false;
    if (shard[0]! >= shard[1]!) return false;
    for (const node of shard) {
      if (!/^worker-node-0[0-3]$/.test(node)) return false;
    }
  }
  if (
    router.assignTenant(lastTenant).join(',') !==
    [shardA, shardB, shardC][lastTenant.charCodeAt(0) - 97]!.join(',')
  ) {
    return false;
  }
  if (router.computeOverlap('a', 'a') !== 2) return false;
  if (router.computeOverlap('a', 'b') > 2 || router.computeOverlap('a', 'c') > 2) return false;
  const simulation = router.simulatePoisonPill('a', ['a', 'b', 'c']);
  if (simulation.crashedNodes.join(',') !== shardA.join(',')) return false;
  const downed = simulation.fullyDownedTenants;
  for (const tenant of downed) {
    if (router.computeOverlap('a', tenant) !== 2) return false;
  }
  const accounted =
    downed.length + simulation.degradedTenants.length + simulation.unaffectedTenants.length;
  if (accounted !== 2) return false;
  for (const tenant of simulation.degradedTenants) {
    const overlap = router.computeOverlap('a', tenant);
    if (overlap < 1 || overlap >= 2) return false;
  }
  for (const tenant of simulation.unaffectedTenants) {
    if (router.computeOverlap('a', tenant) !== 0) return false;
  }
  return true;
};
