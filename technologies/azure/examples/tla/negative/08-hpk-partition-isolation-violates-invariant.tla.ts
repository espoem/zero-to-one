// Seeded-bug spec: mutant hashes only the leading key path and collapses subpartitions onto one logical partition, violating hpkPartitionsStayIsolated (exit 12).
// Bounds: two hierarchical keys ('a','a') and ('a','b') under ['tenantId','userId'], writes of 19 GB and 2 GB, 10 physical partitions, at most 3 transitions. Unmodeled: physical splits, three-level keys, RU query metering, and concurrent writers.
// Implementation: technologies/azure/examples/lib/azure-state.ts (HierarchicalPartitionCollection, re-exported by azure-models.ts).
import {
  HierarchicalPartitionCollectionBug as HierarchicalPartitionCollection,
  LOGICAL_PARTITION_LIMIT_BYTES,
} from './mutants/08-hpk-partition-isolation-bug.ts';

const GB = 1024 * 1024 * 1024;

let collection = new HierarchicalPartitionCollection(['tenantId', 'userId']);
let steps = 0;
let wroteA = false;
let wroteB = false;
let quotaBreached = false;

export const writeTenantA = () => {
  if (steps >= 3 || wroteA) return;
  const result = collection.write({ tenantId: 'a', userId: 'a' }, 19 * GB);
  if (result.status !== 201) quotaBreached = true;
  wroteA = true;
  steps += 1;
};

export const overflowTenantA = () => {
  if (steps >= 3 || !wroteA || wroteB) return;
  const result = collection.write({ tenantId: 'a', userId: 'a' }, 2 * GB);
  if (
    result.status !== 403 ||
    result.substatus !== 1014 ||
    result.code !== 'PartitionKeyRangeIsFull'
  ) {
    quotaBreached = true;
  }
  steps += 1;
};

export const writeTenantB = () => {
  if (steps >= 3 || wroteB || !wroteA) return;
  const result = collection.write({ tenantId: 'a', userId: 'b' }, 2 * GB);
  if (result.status !== 201) quotaBreached = true;
  wroteB = true;
  steps += 1;
};

// Invariant: [Module 08 §6.4](../../../modules/08-data-platforms-sql-cosmos-and-ai-data.md#64-hierarchical-partition-keys) — each distinct hierarchical partition key owns an isolated logical partition under the 20 GB ceiling, and routeQuery targets a full-key read to one partition, a leading prefix to a bounded subset, and fans out when the leading key is omitted.
export const hpkPartitionsStayIsolated = (): boolean => {
  if (quotaBreached) return false;
  if (collection.maxUsageBytes() > LOGICAL_PARTITION_LIMIT_BYTES) return false;
  const expectedPartitions = (wroteA ? 1 : 0) + (wroteB ? 1 : 0);
  if (collection.partitionCount() !== expectedPartitions) return false;
  if (wroteA && wroteB) {
    const single = collection.routeQuery({ tenantId: 'a', userId: 'b' }, 10);
    if (
      single.strategy !== 'single-partition' ||
      single.prefixLength !== 2 ||
      single.partitionsContacted !== 1
    ) {
      return false;
    }
    const prefix = collection.routeQuery({ tenantId: 'a' }, 10);
    if (prefix.strategy !== 'prefix-targeted' || prefix.prefixLength !== 1) return false;
    if (prefix.partitionsContacted < 1 || prefix.partitionsContacted > 10) return false;
    if (prefix.matchedLogicalPartitions !== 2) return false;
    const fanOut = collection.routeQuery({ userId: 'a' }, 10);
    if (fanOut.strategy !== 'fan-out' || fanOut.partitionsContacted !== 10) return false;
    if (fanOut.matchedLogicalPartitions !== 2) return false;
  }
  return true;
};
