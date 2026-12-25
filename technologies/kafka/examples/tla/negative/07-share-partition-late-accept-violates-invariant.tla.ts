// Seeded-bug spec: in the mutant any member can acknowledge a locked record (exit 12).
// Bounds: two records, two members, a delivery limit of two, a lock that lasts one tick, three ticks. Unmodeled: renewed locks, the lock limit, batches, broker failover and dead-letter topics.
// Implementation: technologies/kafka/examples/lib/07-share-partition.ts (SharePartition).
import { SharePartitionLateAccept as SharePartition } from './mutants/07-share-partition-late-accept.ts';

let partition = new SharePartition(2, 1);
partition.append();
partition.append();
let now = 0;
let lastReader: string[] = ['', ''];
let deliveries: number[] = [0, 0];
let acceptedBy: string[] = ['', ''];

export const acquire = (member: 'a' | 'b') => {
  for (const { offset } of partition.acquire(member, 1, now)) {
    lastReader[offset] = member;
    deliveries[offset] = deliveries[offset]! + 1;
  }
};

export const finish = (member: 'a' | 'b', offset: 0 | 1, type: 'accept' | 'release' | 'reject') => {
  if (partition.acknowledge(member, offset, type, now) && type === 'accept') {
    acceptedBy[offset] = member;
  }
};

export const tick = () => {
  if (now >= 3) return;
  now += 1;
};

// Invariant: [Module 07 §3](../../../modules/07-share-groups-and-queues.md#3-the-life-of-a-record) — only the member that received the record last can accept it.
export const onlyTheLastReaderAccepts = (): boolean =>
  acceptedBy.every((member, offset) => member === '' || member === lastReader[offset]);

// Invariant: [Module 07 §3](../../../modules/07-share-groups-and-queues.md#3-the-life-of-a-record) — no record is delivered more often than the limit allows.
export const deliveryLimitHolds = (): boolean => deliveries.every((count) => count <= 2);
