// Seeded-bug spec: the mutant handles a new event although an older one of its key waits for a retry (exit 12).
// Bounds: one key with three events, at most two attempts; every order of new events, retries and decisions by a person, each with success or failure. Unmodeled: other keys, waiting times, a crash that loses the memory of the consumer.
// Implementation: technologies/kafka/examples/lib/14-keyed-retry.ts (KeyedRetry).
import { KeyedRetryPassing as KeyedRetry } from './mutants/14-keyed-retry-passing.ts';

let retry = new KeyedRetry(2);
let received = 0;
let lastHandled = 0;
let inOrder = true;

const handled = (sequence: number) => {
  inOrder = inOrder && sequence > lastHandled;
  lastHandled = sequence;
};

export const receive = (succeeds: boolean) => {
  if (received >= 3) return;
  received += 1;
  const event = { key: 'a', sequence: received };
  if (!retry.admit(event)) return;
  if (succeeds) handled(event.sequence);
  else retry.failed(event);
};

export const tryAgain = (succeeds: boolean) => {
  const due = retry.due('a');
  if (due === undefined) return;
  if (succeeds) handled(due.sequence);
  retry.retried('a', succeeds);
};

export const resume = () => {
  retry.resume('a');
};

export const skip = () => {
  retry.skip('a');
};

// Invariant: [Module 14 §4](../../../modules/14-testing-event-driven-patterns-and-version-history.md#4-retry-without-losing-the-order) — the events of a key are handled in the order in which they arrived.
export const keepsOrder = (): boolean => inOrder;
