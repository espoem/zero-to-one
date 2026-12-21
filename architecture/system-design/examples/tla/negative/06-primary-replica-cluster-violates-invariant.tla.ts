// Seeded-bug spec: readWithLsnPin ignores minLsn and serves stale replica data, so lsnPinnedReadYourWrites must fail (exit 12).
// Bounds: one key 'k', values v1|v2, replication lag 1000 ms, clock advance 500|1000 ms, at most 4 steps.
// Unmodeled: multiple keys, multiple replicas, network reordering, leader failover, and non-monotonic clocks.
// Implementation: architecture/system-design/examples/lib/06-primary-replica-cluster.ts (PrimaryReplicaCluster; re-exported by scaling-models.ts).
import { PrimaryReplicaCluster } from './mutants/primary-replica-cluster-bug.ts';

let cluster = new PrimaryReplicaCluster(1000);
let steps = 0;
let lastWriteLsn = 0;
let latestValue: 'none' | 'v1' | 'v2' = 'none';
let violation = false;

export const write = (value: 'v1' | 'v2') => {
  if (steps >= 4) return;
  const res = cluster.write('k', value);
  if (res.lsn !== lastWriteLsn + 1) violation = true;
  lastWriteLsn = res.lsn;
  latestValue = value;
  steps += 1;
};

export const advanceClock = (ms: 500 | 1000) => {
  if (steps >= 4) return;
  cluster.advanceClock(ms);
  steps += 1;
};

export const readPinned = () => {
  if (steps >= 4) return;
  const res = cluster.readWithLsnPin('k', lastWriteLsn);
  if (res.observedLsn < lastWriteLsn) violation = true;
  if (lastWriteLsn === 0) {
    if (res.value !== undefined) violation = true;
  } else if (res.value !== latestValue) {
    violation = true;
  }
  steps += 1;
};

// Invariant: [Module 06 §1.2](../../../modules/06-scaling-reads-writes-and-partitioning.md#12-read-your-writes-under-replication-lag)
// LSN-pinned reads always observe an LSN at or after the caller's last write and return the
// latest committed value, falling back to the primary while the replica lags.
export const lsnPinnedReadYourWrites = (): boolean => {
  if (violation) return false;
  return lastWriteLsn >= 0 && lastWriteLsn <= 4;
};
