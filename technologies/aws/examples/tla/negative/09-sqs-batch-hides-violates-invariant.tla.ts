// Seeded-bug spec: a message that did not fit into the batch is hidden for the whole timeout (exit 12).
// Bounds: two messages, batches of 1 or 2, visibility timeout 1 second, maxReceiveCount 2, one tick of 1 second at a time, at most 6 steps.
// Unmodeled: deletes (see 09-sqs-visibility-dlq), FIFO groups, long polling, several workers, and the random sample of servers that a real receive asks.
// Implementation: technologies/aws/examples/lib/09-sqs-dlq.ts (SqsQueueSimulation).
import { SqsQueueSimulation } from './mutants/09-sqs-batch-hides-bug.ts';

let queue = new SqsQueueSimulation({
  visibilityTimeoutSeconds: 1,
  maxReceiveCount: 2,
  deterministic: true,
});
queue.sendMessage('a', 0);
queue.sendMessage('b', 0);
let now = 0;
let steps = 0;
let inFlight = 0;

export const receive = (batch: 1 | 2) => {
  if (steps >= 6) return;
  steps += 1;
  inFlight += queue.receiveMessages(batch, now).length;
};

export const tick = () => {
  if (steps >= 6) return;
  steps += 1;
  now += 1000;
  inFlight = 0;
};

export const redrive = () => {
  if (steps >= 6) return;
  steps += 1;
  queue.redriveDlq(now);
};

// Invariant: [Module 09 §2](../../../modules/09-messaging-integration-and-streaming.md#2-amazon-sqs-architecture--lifecycle-internals)
// Only a message that a receiver got is in flight. One that did not fit into the batch stays visible.
export const onlyReceivedMessagesAreInFlight = (): boolean =>
  queue.getQueueLength(now).inFlight === inFlight;

// Invariant: [Module 09 §2](../../../modules/09-messaging-integration-and-streaming.md#2-amazon-sqs-architecture--lifecycle-internals)
// Without a delete, each message is in the queue or in the dead-letter queue, also after a redrive.
export const noMessageIsLost = (): boolean => {
  const { primary, dlq } = queue.getQueueLength(now);
  return primary + dlq === 2;
};
