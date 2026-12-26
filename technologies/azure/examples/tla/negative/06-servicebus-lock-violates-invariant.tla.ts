// Seeded-bug spec: mutant dead-letters on first expiry, violating deadLetterOnlyAtMaxDelivery (exit 12).
// Bounds: lockDurationMs = 1000, maxDeliveryCount = 2, 1 message, at most 5 steps. Unmodeled: prefetch buffers, sessions, duplicate detection, real broker timing, and multiple competing receivers.
// Implementation: technologies/azure/examples/lib/azure-state.ts (ServiceBusQueue).
import { ServiceBusQueueBug as ServiceBusQueue } from './mutants/06-servicebus-lock-bug.ts';

let queue = new ServiceBusQueue({ lockDurationMs: 1_000, maxDeliveryCount: 2 });
let nowMs = 0;
let steps = 0;
let receives = 0;
let token = '';
let lockedUntil = 0;
let wrongComplete = false;

export const send = () => {
  if (steps >= 5) return;
  if (queue.pendingCount() > 0) return;
  queue.send('order', undefined, nowMs);
  steps += 1;
};

export const receive = () => {
  if (steps >= 5) return;
  const message = queue.receive(nowMs);
  if (!message) return;
  receives += 1;
  token = message.lockToken ?? '';
  lockedUntil = nowMs + 1_000;
  steps += 1;
};

/** The time passes, but the broker did not look at the lock yet. */
export const expire = () => {
  if (steps >= 5) return;
  nowMs += 1_001;
  steps += 1;
};

export const complete = () => {
  if (steps >= 5 || token === '') return;
  const { ok } = queue.complete(token, nowMs);
  if (ok !== nowMs <= lockedUntil) wrongComplete = true;
  if (ok) token = '';
  steps += 1;
};

export const expireAndSweep = () => {
  if (steps >= 5) return;
  nowMs += 1_001;
  queue.sweep(nowMs);
  steps += 1;
};

// Invariant: [Module 06 §3.2](../../../modules/06-serverless-messaging-and-event-integration.md#32-peek-lock-the-receive-state-machine) — a message reaches the DLQ with MaxDeliveryCountExceeded only after MaxDeliveryCount deliveries, never earlier.
export const deadLetterOnlyAtMaxDelivery = (): boolean => {
  if (queue.deadLetterCount() > 0) {
    return receives >= 2 && queue.deadLetterReason('msg-1') === 'MaxDeliveryCountExceeded';
  }
  return queue.pendingCount() <= 1;
};

// Invariant: [Module 06 §3.2](../../../modules/06-serverless-messaging-and-event-integration.md#32-peek-lock-the-receive-state-machine) — a receiver completes a message only while it holds the lock. After the lock ended, the call fails.
export const onlyTheLockHolderCompletes = (): boolean => !wrongComplete;
