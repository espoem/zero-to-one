// Seeded-bug spec: consumer double-applies duplicate events, so outboxAndConsumerExactOnce must fail (exit 12).
// Bounds: one account 'a', eventIds e1|e2, deltas 10|-5, failMidTransaction true|false, outbox relay and out-of-order/duplicate delivery, at most 4 steps.
// Unmodeled: multiple accounts, relay crash between publishing and marking published, and unbounded buffer eviction.
// Implementation: architecture/system-design/examples/lib/21-backend-patterns.ts (TransactionalOutboxStore, IdempotentProjectionConsumer).
import {
  IdempotentProjectionConsumer,
  TransactionalOutboxStore,
  type OutboxRecord,
} from './mutants/outbox-idempotent-consumer-bug.ts';

let store = new TransactionalOutboxStore();
let consumer = new IdempotentProjectionConsumer();
let emitted: OutboxRecord[] = [];
let steps = 0;
let committedBalance = 0;
let committedCount = 0;
let violation = false;

export const commit = (eventId: 'e1' | 'e2', delta: 10 | -5, failMid: boolean) => {
  if (steps >= 4) return;
  const balBefore = store.getBalance('a');
  const countBefore = store.getOutboxCount();
  let threw = false;
  try {
    const rec = store.commitTransfer({
      accountId: 'a',
      eventId,
      deltaCents: delta,
      failMidTransaction: failMid,
    });
    emitted = [...emitted, rec];
  } catch {
    threw = true;
    if (balBefore + delta >= 0 && !failMid) violation = true;
    if (store.getBalance('a') !== balBefore || store.getOutboxCount() !== countBefore) {
      violation = true;
    }
  }
  if (!threw) {
    if (failMid || balBefore + delta < 0) violation = true;
    committedBalance += delta;
    committedCount += 1;
  }
  steps += 1;
};

export const relayAll = () => {
  if (steps >= 4) return;
  const relayed = store.relayPendingInOrder();
  for (const ev of relayed) {
    consumer.consume(ev);
  }
  steps += 1;
};

export const deliverEvent = (idx: 0 | 1 | 2) => {
  if (steps >= 4 || idx >= emitted.length) return;
  consumer.consume(emitted[idx]!);
  steps += 1;
};

// Invariant: [Module 27 §2.5](../../../modules/27-backend-architecture-patterns.md#25-event-driven-architecture-eda)
// Failed or negative-balance commits mutate neither balance nor outbox, and consumer
// deduplication plus sequence buffering never double-apply any event.
export const outboxAndConsumerExactOnce = (): boolean => {
  if (violation) return false;
  if (store.getBalance('a') !== committedBalance) return false;
  if (store.getOutboxCount() !== committedCount) return false;
  if (consumer.getProcessedCount() > committedCount) return false;
  if (
    consumer.getProcessedCount() === committedCount &&
    consumer.getTotal('a') !== committedBalance
  ) {
    return false;
  }
  return true;
};
