// Seeded-bug spec: the mutant elects any living replica, which loses confirmed records (exit 12).
// Bounds: three replicas, min.insync.replicas 2, at most two records, two crashes and one removal of a slow follower. Unmodeled: lost disks, network partitions between brokers, unclean shutdown detection, and the controller quorum.
// Implementation: technologies/kafka/examples/lib/05-replicated-partition.ts (ReplicatedPartition).
import { ReplicatedPartitionBug as ReplicatedPartition } from './mutants/05-replicated-partition-bug.ts';

let partition = new ReplicatedPartition(3, 2);
let confirmed: string[] = [];
let produced = 0;
let crashes = 0;
let drops = 0;

const observe = () => {
  if (partition.leader === null) return;
  const log = partition.replicas[partition.leader]!.log;
  while (confirmed.length < partition.highWatermark && log[confirmed.length]) {
    confirmed.push(log[confirmed.length]!.value);
  }
};

export const produce = () => {
  if (produced >= 2) return;
  if (partition.produce(produced === 0 ? 'a' : 'b') === 'appended') produced += 1;
  observe();
};

export const replicate = (follower: 0 | 1 | 2) => {
  partition.replicate(follower);
  observe();
};

export const dropLagging = (follower: 0 | 1 | 2) => {
  if (drops >= 1) return;
  drops += 1;
  partition.dropLagging(follower);
  observe();
};

export const crash = (id: 0 | 1 | 2) => {
  if (crashes >= 2 || !partition.replicas[id]!.alive) return;
  crashes += 1;
  partition.crash(id);
  observe();
};

export const restart = (id: 0 | 1 | 2) => {
  if (partition.replicas[id]!.alive) return;
  partition.restart(id);
  observe();
};

// Invariant: [Module 05 §3](../../../modules/05-replication-in-sync-replicas-and-kraft.md#3-choosing-a-new-leader) — the leader always holds every confirmed record.
export const confirmedRecordsAreOnTheLeader = (): boolean =>
  partition.leader === null ||
  confirmed.every(
    (value, offset) => partition.replicas[partition.leader!]!.log[offset]?.value === value,
  );
