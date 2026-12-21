// Seeded-bug spec: mutant ignores the 20 GB ceiling and accepts overflow writes, violating logicalPartitionStaysWithinCeiling (exit 12).
// Bounds: one logical partition, writes of 2 GB, 19 GB, the 20 GB full limit, and 1 byte, at most 4 transitions. Unmodeled: physical splits, hierarchical partition keys, concurrent writers, and RU throttling.
// Implementation: technologies/azure/examples/lib/azure-state.ts (LogicalPartition, re-exported by azure-models.ts).
import {
  LOGICAL_PARTITION_LIMIT_BYTES,
  LogicalPartitionBug as LogicalPartition,
} from './mutants/08-logical-partition-quota-bug.ts';

const GB = 1024 * 1024 * 1024;

let partition = new LogicalPartition();
let steps = 0;
let quotaBreached = false;

export const write2Gb = () => {
  if (steps >= 4 || partition.bytesUsed !== 0) return;
  const result = partition.write(2 * GB);
  if (result.status !== 201) quotaBreached = true;
  steps += 1;
};

export const write19Gb = () => {
  if (steps >= 4 || partition.bytesUsed !== 0) return;
  const result = partition.write(19 * GB);
  if (result.status !== 201) quotaBreached = true;
  steps += 1;
};

export const overflowWith2Gb = () => {
  if (steps >= 4 || partition.bytesUsed !== 19 * GB) return;
  const before = partition.bytesUsed;
  const result = partition.write(2 * GB);
  if (
    result.status !== 403 ||
    result.substatus !== 1014 ||
    result.code !== 'PartitionKeyRangeIsFull' ||
    partition.bytesUsed !== before
  ) {
    quotaBreached = true;
  }
  steps += 1;
};

export const fillToLimit = () => {
  if (steps >= 4 || partition.bytesUsed !== 0) return;
  const result = partition.write(LOGICAL_PARTITION_LIMIT_BYTES);
  if (result.status !== 201) quotaBreached = true;
  steps += 1;
};

export const overflowWithOneByte = () => {
  if (steps >= 4 || partition.bytesUsed !== LOGICAL_PARTITION_LIMIT_BYTES) return;
  const before = partition.bytesUsed;
  const result = partition.write(1);
  if (
    result.status !== 403 ||
    result.substatus !== 1014 ||
    result.code !== 'PartitionKeyRangeIsFull' ||
    partition.bytesUsed !== before
  ) {
    quotaBreached = true;
  }
  steps += 1;
};

// Invariant: [Module 08 §6.1](../../../modules/08-data-platforms-sql-cosmos-and-ai-data.md#61-the-ceilings) — a logical partition never exceeds the 20 GB ceiling; an overflowing write returns 403/1014 PartitionKeyRangeIsFull and leaves bytesUsed unchanged.
export const logicalPartitionStaysWithinCeiling = (): boolean => {
  if (quotaBreached) return false;
  return partition.bytesUsed <= LOGICAL_PARTITION_LIMIT_BYTES;
};
