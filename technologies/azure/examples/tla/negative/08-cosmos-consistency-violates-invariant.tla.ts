// Seeded-bug spec: mutant ignores the Session token, violating consistencyGuarantees (exit 12).
// Bounds: values 'a' | 'b', replica lag in {0, 1, 2}, session token = latest write LSN, at most 4 steps. Unmodeled: multi-region write conflicts, Bounded Staleness K/T windows, and quorum round-trip latency.
// Implementation: technologies/azure/examples/lib/azure-state.ts (CosmosConsistencyWorld).
import { CosmosConsistencyWorldBug as CosmosConsistencyWorld } from './mutants/08-cosmos-consistency-bug.ts';

let world = new CosmosConsistencyWorld();
let steps = 0;
let latestToken = 0;

export const write = (value: 'a' | 'b') => {
  if (steps >= 4) return;
  latestToken = world.write(value);
  steps += 1;
};

export const setLag = (lag: 0 | 1 | 2) => {
  if (steps >= 4) return;
  world.setReplicaLag(lag);
  steps += 1;
};

export const replicateAll = () => {
  if (steps >= 4) return;
  world.replicateAll();
  steps += 1;
};

// Invariant: [Module 08 §7.1](../../../modules/08-data-platforms-sql-cosmos-and-ai-data.md#71-the-five-consistency-levels) — Strong reads always return the latest committed version, and Session reads carrying the latest write token never fall below that version.
export const consistencyGuarantees = (): boolean => {
  const latest = world.committedCount();
  if (latest === 0) return true;
  const strong = world.read({ consistency: 'Strong' });
  if (strong.lsn !== latest || strong.stale) return false;
  if (latestToken > 0) {
    const session = world.read({ consistency: 'Session', sessionToken: latestToken });
    if (session.lsn < latestToken) return false;
  }
  return true;
};
