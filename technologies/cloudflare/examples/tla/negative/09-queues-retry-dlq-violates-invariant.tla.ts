// Seeded-bug spec: mutant dead-letters on attempts >= maxRetries instead of > maxRetries, so queueRetryDlqStateMachine fails early (exit 12).
// Bounds: maxRetries 2, one message starting at attempts 1, consumer outcomes ack|retry|throw, at most 4 delivery attempts.
// Unmodeled: batch-level unhandled exception redelivery, visibility timeouts, backoff delays up to 300 s, DLQ redrive scripts, and concurrency.
// Implementation: technologies/cloudflare/examples/lib/edge-models.ts (QueuesEngine).
import { QueuesEngine, type QueueMessage } from './mutants/09-queues-bug.ts';

let engine = new QueuesEngine<string>(2);
let message: QueueMessage<string> = { id: 'msg', body: 'payload', attempts: 1 };
let acked = false;
let steps = 0;
let violation = false;

const observe = () => {
  const inDlq = engine.deadLetterQueue.some((m) => m.id === 'msg');
  const inAcked = engine.ackedMessages.includes('msg');
  if (inDlq && inAcked) violation = true;
  if (inDlq && message.attempts <= engine.maxRetries) violation = true;
  if (!inDlq && !inAcked && message.attempts > engine.maxRetries) violation = true;
  if (acked && !inAcked) violation = true;
};

const finished = () => acked || engine.deadLetterQueue.some((m) => m.id === 'msg');

export const deliverAck = async () => {
  if (steps >= 4 || finished()) return;
  await engine.processBatch([message], async (_m, ctrl) => {
    ctrl.ack();
  });
  acked = true;
  observe();
  steps += 1;
};

export const deliverRetry = async () => {
  if (steps >= 4 || finished()) return;
  await engine.processBatch([message], async (_m, ctrl) => {
    ctrl.retry();
  });
  observe();
  steps += 1;
};

export const deliverThrow = async () => {
  if (steps >= 4 || finished()) return;
  await engine.processBatch([message], async () => {
    throw new Error('consumer failure');
  });
  observe();
  steps += 1;
};

// Invariant: [Module 09 §1](../../../modules/09-queues-and-durable-workflows.md#1-cloudflare-queues-at-least-once-messaging-architecture) — a message is acknowledged only when acked, never appears in both the acked set and the DLQ, and reaches the DLQ exactly after attempts exceed maxRetries.
export const queueRetryDlqStateMachine = (): boolean => !violation;
