// Seeded-bug negative spec: receive() ignores visibleAfter and redelivers before visibility timeout (expected exit 12).
// Bounds: one queue with visibilityTimeoutMs=1000 and maxReceiveCount=2; one enqueued message chosen from
// {'m1','m2'} with key in {'k1','k2'}; receive wait ticks in {0,1} (0ms or 1000ms); at most 6 operations.
// Unmodeled: wall-clock jitter, long polling, FIFO message groups, deduplication windows, DLQ redrive, ack visibility races.
// Implementation: architecture/cloud-foundations/examples/lib/cloud-models.ts (CloudQueue).
import { CloudQueue } from './mutants/09-cloud-queue-ignores-visibility.ts';

const queue = new CloudQueue(1000, 2);
let now = 0;
let steps = 0;
let enqueued = false;
let lastReceiveId = 'none';
let lastReceiveAt = 0;
let earlyRedelivery = false;
let ackedKeys: string[] = [];
let ackLedgerMismatch = false;

export function enqueueMessage(id: 'm1' | 'm2', key: 'k1' | 'k2'): void {
  if (steps >= 6 || enqueued) return;
  queue.enqueue(`body-${id}`, key, now, id);
  enqueued = true;
  steps += 1;
}

export function receiveAt(waitTicks: 0 | 1): void {
  if (steps >= 6) return;
  now += waitTicks * 1000;
  const msg = queue.receive(now);
  if (msg) {
    if (lastReceiveId === msg.id && now - lastReceiveAt < queue.visibilityTimeoutMs) {
      earlyRedelivery = true;
    }
    lastReceiveId = msg.id;
    lastReceiveAt = now;
  }
  steps += 1;
}

export function acknowledgeMessage(key: 'k1' | 'k2', messageId: 'm1' | 'm2'): void {
  if (steps >= 6) return;
  const alreadyProcessed = ackedKeys.includes(key);
  const result = queue.acknowledge(messageId, key);
  if (result.processed) ackedKeys = [...ackedKeys, key];
  if (result.processed !== !alreadyProcessed || result.duplicate !== alreadyProcessed) {
    ackLedgerMismatch = true;
  }
  steps += 1;
}

// Invariant: [Module 09 §3](../../../modules/09-messaging-and-event-driven-integration.md#3-visibility-timeout-poison-messages-and-dlqs)
// A received message is never redelivered before its visibility timeout elapses.
export function visibilityTimeoutHidesMessage(): boolean {
  return !earlyRedelivery;
}

// Invariant: [Module 09 §3](../../../modules/09-messaging-and-event-driven-integration.md#3-visibility-timeout-poison-messages-and-dlqs)
// Messages reach the dead-letter queue only after receiveCount exceeds maxReceiveCount.
export function dlqOnlyAfterMaxReceiveCountExceeded(): boolean {
  return queue.deadLetterQueue.every((msg) => msg.receiveCount > queue.maxReceiveCount);
}

// Invariant: [Module 09 §4](../../../modules/09-messaging-and-event-driven-integration.md#4-consumer-idempotency-and-the-transactional-outbox-pattern)
// Acknowledging each idempotency key once processes it; every repeat acknowledgement is reported as a duplicate without reprocessing.
export function idempotentAckDeduplicates(): boolean {
  return !ackLedgerMismatch && new Set(ackedKeys).size === ackedKeys.length;
}
