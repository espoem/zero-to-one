// Seeded failure: mutant disables monotonic fencing token rejection, letting stale tokens overwrite newer state.
// Bounds: fencing tokens in {1, 2, 3}; write payloads 'v1' | 'v2' | 'v3'; at most 4 writes.
// Unmodeled: lock-service token issuance internals, storage persistence across crashes, and multi-key writes.
import { FencedStorage } from './mutants/03-clocks-and-fencing-unmonotonic.ts';

let storage = new FencedStorage();
let maxAcceptedToken = 0;
let lastAcceptedVal: string | null = null;
let staleAccepted = false;
let steps = 0;

export function attemptWrite(token: 1 | 2 | 3, val: 'v1' | 'v2' | 'v3'): void {
  if (steps >= 4) return;
  const res = storage.write(token, val);
  if (token < maxAcceptedToken && res.success) {
    staleAccepted = true;
  }
  if (res.success && token >= maxAcceptedToken) {
    maxAcceptedToken = token;
    lastAcceptedVal = val;
  }
  steps += 1;
}

// Invariant: [Module 03 §6](../../../modules/03-time-clocks-and-ordering.md#6-distributed-leases-gc-pauses-and-fencing-tokens)
// Storage rejects every write whose fencing token is strictly lower than the highest accepted token,
// preserving the value written under the latest token.
export function monotonicFenceAccepted(): boolean {
  return !staleAccepted && storage.read() === lastAcceptedVal;
}
