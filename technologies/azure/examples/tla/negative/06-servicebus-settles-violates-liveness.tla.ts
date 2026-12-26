// Seeded-bug spec: a message that fails each time stays locked forever (exit 13).
// Bounds: one message, lockDurationMs = 1000, maxDeliveryCount = 2, one sweep for each lock.
// Unmodeled: several messages and receivers, renewal of locks, sessions, and the time to live of a message.
// Fairness: a receiver keeps polling, and the broker looks at a lock after it ended. The receiver may crash each time, so completing is possible, but never required.
// Implementation: technologies/azure/examples/lib/azure-state.ts (ServiceBusQueue).
import { ServiceBusQueue } from './mutants/06-servicebus-no-dead-letter-bug.ts';

let queue = new ServiceBusQueue({ lockDurationMs: 1_000, maxDeliveryCount: 2 });
queue.send('order');
let nowMs = 0;
let token = '';
let completed = false;

/** @fair */
export const receive = () => {
  if (token !== '') return;
  token = queue.receive(nowMs)?.lockToken ?? '';
};

export const complete = () => {
  if (token === '') return;
  completed = queue.complete(token, nowMs).ok;
  token = '';
};

/** @fair */
export const expireAndSweep = () => {
  if (token === '') return;
  nowMs += 1_001;
  queue.sweep(nowMs);
  token = '';
};

// Invariant: [Module 06 §3.2](../../../modules/06-serverless-messaging-and-event-integration.md#32-peek-lock-the-receive-state-machine) — each message ends at some time: it is completed, or it is in the dead-letter queue. It is not delivered forever.
/** @eventually */
export const messageSettles = (): boolean => completed || queue.deadLetterCount() === 1;
