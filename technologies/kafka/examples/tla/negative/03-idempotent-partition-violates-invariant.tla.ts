// Seeded-bug spec: the mutant forgets the sequence check, so a retried batch that left the window is appended again (exit 12).
// Bounds: one producer in epoch 0, batches of one record with sequences 0..3, two retained batches, at most 5 append requests in any order. Unmodeled: several producers, epoch bumps, sequence wrap-around, replication, leader changes, and state expiry.
// Implementation: technologies/kafka/examples/lib/03-idempotent-partition.ts (IdempotentPartition).
import { IdempotentPartitionBug as IdempotentPartition } from './mutants/03-idempotent-partition-bug.ts';

let partition = new IdempotentPartition(2);
let requests = 0;

export const receive = (sequence: 0 | 1 | 2 | 3) => {
  if (requests >= 5) return;
  // The first request a producer sends always carries sequence 0.
  if (partition.log.length === 0 && sequence !== 0) return;
  partition.append({ producerId: 1, epoch: 0, baseSequence: sequence, count: 1 });
  requests += 1;
};

// Invariant: [Module 03 §4](../../../modules/03-producers-partitioning-batching-and-idempotence.md#4-acknowledgements-retries-and-idempotence) — the log holds sequences 0, 1, 2, … with no gap and no repetition.
export const sequencesAreDense = (): boolean =>
  partition.log.every((record, index) => record.sequence === index);
