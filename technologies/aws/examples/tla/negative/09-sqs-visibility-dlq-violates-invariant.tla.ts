// Seeded-bug spec: mutant copy differs by one seeded bug; expected exit 12 (-violates-invariant).
// Bounds: one message body, visibility timeout 1 second, maxReceiveCount 2, virtual clock values {0, 1000, 2000, 3000}, at most 4 send/receive/delete transitions.
// Unmodeled: DLQ redrive (uses wall-clock Date.now), batch sizes above 1, FIFO message groups, and concurrent workers racing on the same receipt handle.
// Implementation: technologies/aws/examples/lib/09-sqs-dlq.ts (SqsQueueSimulation).
import { SqsQueueSimulation } from './mutants/09-sqs-dlq-bug.ts';

type Clock = 0 | 1000 | 2000 | 3000;

let queue = new SqsQueueSimulation({
  visibilityTimeoutSeconds: 1,
  maxReceiveCount: 2,
  deterministic: true,
});
let steps: 0 | 1 | 2 | 3 | 4 = 0;

let sent = false;
let visibleAt: Clock | 0 = 0;
let receiveCount: 0 | 1 | 2 | 3 = 0;
let delivered = false;
let receipt = '';
let deleteViolation = false;
let lastExpected: 'yes' | 'no' | 'none' = 'none';
let lastActual: 'yes' | 'no' | 'none' = 'none';

export const send = (time: Clock) => {
  if (steps >= 4 || sent) return;
  queue.sendMessage('payload', time);
  sent = true;
  visibleAt = time;
  receiveCount = 0;
  delivered = false;
  receipt = '';
  steps = (steps + 1) as 0 | 1 | 2 | 3 | 4;
};

export const receive = (time: Clock) => {
  if (steps >= 4 || !sent) return;
  const visible = time >= visibleAt;
  const nextCount = receiveCount + 1;
  const expected = visible && nextCount <= 2;
  const batch = queue.receiveMessages(1, time);
  const actual = batch.length === 1;
  lastExpected = expected ? 'yes' : 'no';
  lastActual = actual ? 'yes' : 'no';
  if (visible) {
    receiveCount = nextCount > 3 ? 3 : (nextCount as 0 | 1 | 2 | 3);
    if (nextCount > 2) {
      sent = false;
      delivered = false;
      receipt = '';
    } else if (actual) {
      visibleAt = (time + 1000) as Clock;
      delivered = true;
      receipt = batch[0]?.receiptHandle ?? '';
    } else {
      visibleAt = (time + 1000) as Clock;
      delivered = false;
    }
  }
  steps = (steps + 1) as 0 | 1 | 2 | 3 | 4;
};

export const deleteLast = () => {
  if (steps >= 4 || !delivered) return;
  if (!queue.deleteMessage(receipt)) {
    deleteViolation = true;
  } else {
    sent = false;
    delivered = false;
    receipt = '';
  }
  steps = (steps + 1) as 0 | 1 | 2 | 3 | 4;
};

// Invariant: [Module 09 §2](../../../modules/09-messaging-integration-and-streaming.md#2-amazon-sqs-architecture--lifecycle-internals)
// Messages stay invisible until the visibility timeout elapses, move to the DLQ on the third receive when maxReceiveCount is 2, and a delivered receipt handle always deletes.
export const visibilityAndDlqBoundary = (): boolean => {
  if (deleteViolation) return false;
  if (lastExpected !== 'none' && lastExpected !== lastActual) return false;
  if (delivered && receipt === '') return false;
  return true;
};
