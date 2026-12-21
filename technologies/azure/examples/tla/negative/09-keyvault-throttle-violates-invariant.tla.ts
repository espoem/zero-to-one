// Seeded-bug spec: mutant accepts more than the rolling limit, violating withinRollingLimit (exit 12).
// Bounds: limit 2 units, windowMs 2, weights in {1, 2}, fixed nowMs = 0, at most 4 steps. Unmodeled: advancing time and refill, weighted HSM key operations, and multi-client shared buckets.
// Implementation: technologies/azure/examples/lib/azure-state.ts (KeyVaultThrottleBucket).
import { KeyVaultThrottleBucketBug as KeyVaultThrottleBucket } from './mutants/09-keyvault-throttle-bug.ts';

let bucket = new KeyVaultThrottleBucket({ limit: 2, windowMs: 2 });
let steps = 0;
let acceptedWeight = 0;

export const consume = (weight: 1 | 2) => {
  if (steps >= 4) return;
  const result = bucket.consume(weight, 0);
  if (result.allowed) acceptedWeight += weight;
  steps += 1;
};

// Invariant: [Module 09 §1.4](../../../modules/09-security-monitoring-and-bcdr.md#14-throttling-limits-and-client-side-resilience) — the weighted rolling 10-second bucket never accepts more than its limit within the window; excess operations return 429.
export const withinRollingLimit = (): boolean => acceptedWeight <= 2;
