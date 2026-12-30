// Seeded-bug negative spec: the old partition is removed before the audit (expected exit 12).
// Bounds: intervals 0 and 1; interval 0 starts with a published partition; each run stages a good or a bad output of two rows or one; one backfill over both intervals with a limit of 1. Unmodeled: the task graph and its cycles, retries, the order of rows, more than one backfill, a crash between the audit and the swap, and the link between runs and claims (stage and publish fire independently of the claims).
// Implementation: architecture/data-systems/examples/lib/partition-pipeline.ts (PartitionStore, Backfill).
import { Backfill, PartitionStore } from './mutants/partition-pipeline-delete-before-audit.ts';

const passes = (rows: readonly string[]): boolean => !rows.includes('bad');

let store = new PartitionStore();
store.stage(0, ['a', 'b']);
store.publish(0, passes);
let backfill = new Backfill(store, 0, 2, 1);
let wasPublished: Record<0 | 1, boolean> = { 0: true, 1: false };

export const start = () => {
  backfill.start();
};

export const stage = (interval: 0 | 1, good: boolean) => {
  store.stage(interval, good ? ['a', 'b'] : ['bad']);
};

export const publish = (interval: 0 | 1) => {
  if (store.publish(interval, passes)) wasPublished[interval] = true;
};

export const finish = (interval: 0 | 1) => {
  backfill.finish(interval);
};

// Invariant: [Module 13 §8](../../../modules/13-analytical-modelling-table-formats-and-dbt.md#8-pipeline-runs-intervals-retries-and-backfill) — a partition that was published stays readable, even after a failed audit.
export const publishedPartitionStaysReadable = (): boolean =>
  (!wasPublished[0] || store.read(0) !== undefined) &&
  (!wasPublished[1] || store.read(1) !== undefined);
