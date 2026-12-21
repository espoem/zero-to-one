// Seeded-bug spec: mutant routes a poisoned message to the DLQ after only 1 of 2 allowed delivery attempts (exit 12).
// Bounds: three pre-published messages (m1, m2 ordering key A; m3 ordering key B), ordering enabled, maxDeliveryAttempts = 2, pull nowMs in {0, 1000, 2000}, at most 6 steps. Unmodeled: ack-deadline expiry timing, concurrent subscribers, seek/snapshots, exactly-once delivery, push subscriptions, and BigQuery/GCS subscription sinks.
// Implementation: technologies/gcp/examples/lib/gcp-models.ts (PubSubSubscriptionSimulator).
import { PubSubSubscriptionSimulatorBug as PubSubSubscriptionSimulator } from './mutants/07-pubsub-dlq-bug.ts';

const sub = new PubSubSubscriptionSimulator(true, 10, 2);
sub.publish({ id: 'm1', data: 'Order Created', orderingKey: 'A', publishTimeMs: 1000 });
sub.publish({ id: 'm2', data: 'Payment Authorized', orderingKey: 'A', publishTimeMs: 1010 });
sub.publish({ id: 'm3', data: 'Cart Created', orderingKey: 'B', publishTimeMs: 1005 });

let attemptsM1 = 0;
let attemptsM2 = 0;
let attemptsM3 = 0;
let m1Retired = false;
let m2Delivered = false;
let orderingViolation = false;
let dlqMessageAttempts = 0;
let steps = 0;

export const pullMessages = (nowMs: 0 | 1000 | 2000): void => {
  if (steps >= 6) return;
  const batch = sub.pull(nowMs);
  let batchContainsM2 = false;
  for (const msg of batch) {
    if (msg.id === 'm1') attemptsM1 += 1;
    if (msg.id === 'm2') {
      attemptsM2 += 1;
      batchContainsM2 = true;
    }
    if (msg.id === 'm3') attemptsM3 += 1;
  }
  if (batchContainsM2) {
    m2Delivered = true;
    if (!m1Retired) orderingViolation = true;
  }
  steps += 1;
};

export const acknowledgeMessage = (id: 'm1' | 'm2' | 'm3'): void => {
  if (steps >= 6) return;
  if (id === 'm1' && attemptsM1 === 0) return;
  if (id === 'm2' && attemptsM2 === 0) return;
  if (id === 'm3' && attemptsM3 === 0) return;
  const acknowledged = sub.acknowledge(id);
  if (!acknowledged) return;
  if (id === 'm1') m1Retired = true;
  steps += 1;
};

export const nackMessage = (id: 'm1' | 'm2' | 'm3'): void => {
  if (steps >= 6) return;
  if (id === 'm1' && attemptsM1 === 0) return;
  if (id === 'm2' && attemptsM2 === 0) return;
  if (id === 'm3' && attemptsM3 === 0) return;
  const result = sub.handleNackOrTimeout(id);
  if (result.movedToDlq) {
    if (id === 'm1') {
      dlqMessageAttempts = attemptsM1;
      m1Retired = true;
    }
    if (id === 'm2') dlqMessageAttempts = attemptsM2;
    if (id === 'm3') dlqMessageAttempts = attemptsM3;
  }
  steps += 1;
};

// Invariant: [Module 07 §1.3](../../../modules/07-pubsub-eventarc-and-bigquery-architecture.md#13-message-ordering-exactly-once-delivery-and-dead-letter-topics) — with ordering keys enabled, m2 (same ordering key A as m1) is never delivered until m1 is acknowledged or dead-lettered.
export const orderingKeysSerializeDelivery = (): boolean => {
  if (orderingViolation) return false;
  if (m2Delivered) return m1Retired;
  return true;
};

// Invariant: [Module 07 §1.3](../../../modules/07-pubsub-eventarc-and-bigquery-architecture.md#13-message-ordering-exactly-once-delivery-and-dead-letter-topics) — a message is moved to the dead-letter queue only after reaching maxDeliveryAttempts = 2.
export const dlqOnlyAfterMaxAttempts = (): boolean => {
  if (dlqMessageAttempts === 0) return true;
  return dlqMessageAttempts >= 2;
};
