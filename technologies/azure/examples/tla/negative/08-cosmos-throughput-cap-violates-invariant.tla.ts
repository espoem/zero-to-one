// Seeded-bug spec: mutant ignores the per-partition RU cap and accepts every request, violating perPartitionCapHolds (exit 12).
// Bounds: totalRuPerSec 4 across 2 physical partitions (cap 2 RU/s each), fixed partition key 'a', request sizes {1, 2} RU, fixed window nowMs = 0, at most 4 steps. Unmodeled: advancing time windows and refill, multi-key traffic, autoscale provisioning, and RU dilution after splits.
// Implementation: technologies/azure/examples/lib/azure-state.ts (CosmosThroughputPool, re-exported by azure-models.ts).
import { CosmosThroughputPoolBug as CosmosThroughputPool } from './mutants/08-cosmos-throughput-cap-bug.ts';

let pool = new CosmosThroughputPool({ totalRuPerSec: 4, physicalPartitionCount: 2 });
let steps = 0;
let acceptedRu = 0;
let throttleSignalBroken = false;

export const consume = (ru: 1 | 2) => {
  if (steps >= 4) return;
  const result = pool.consumeAt('a', ru, 0);
  if (result.throttled) {
    if (result.status !== 429 || result.retryAfterMs <= 0) throttleSignalBroken = true;
  } else {
    acceptedRu += ru;
  }
  steps += 1;
};

// Invariant: [Module 08 §6.2](../../../modules/08-data-platforms-sql-cosmos-and-ai-data.md#62-the-hot-partition-scenario) — a hot logical partition never accepts more than its per-partition RU/s cap inside one second; requests that would exceed the cap return 429 with a positive retry-after signal and consume no RU.
export const perPartitionCapHolds = (): boolean => {
  if (throttleSignalBroken) return false;
  return acceptedRu <= pool.perPartitionCap();
};
