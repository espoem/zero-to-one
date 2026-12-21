// Seeded-bug spec: mutant leaves redundancy GRS after failover, violating failoverDemotesToLrs (exit 12).
// Bounds: redundancy GRS, write values 'v1' | 'v2', timestamps {0, 60_000}, at most 4 steps. Unmodeled: planned failover, GZRS/RA-GZRS demotions, DNS propagation, and real replication lag.
// Implementation: technologies/azure/examples/lib/azure-state.ts (GeoReplicatedBlob).
import { GeoReplicatedBlobBug as GeoReplicatedBlob } from './mutants/07-geo-failover-bug.ts';

let blob = new GeoReplicatedBlob({ redundancy: 'GRS' });
let nowMs = 0;
let steps = 0;
let failedOver = false;

export const write = (content: 'v1' | 'v2') => {
  if (steps >= 4) return;
  blob.write(content, nowMs);
  steps += 1;
};

export const replicate = () => {
  if (steps >= 4) return;
  blob.replicate(nowMs);
  steps += 1;
};

export const advance = () => {
  if (steps >= 4) return;
  nowMs += 60_000;
  steps += 1;
};

export const failover = () => {
  if (steps >= 4) return;
  blob.unplannedFailover(nowMs);
  failedOver = true;
  steps += 1;
};

// Invariant: [Module 07 §4.2](../../../modules/07-storage-blob-files-and-data-protection.md#42-customer-initiated-failover) — a GRS account rejects secondary reads while geo-redundant and is demoted to LRS after an unplanned failover.
export const failoverDemotesToLrs = (): boolean => {
  if (failedOver) return blob.redundancy === 'LRS';
  return blob.redundancy === 'GRS' && blob.readSecondary().status === 403;
};
