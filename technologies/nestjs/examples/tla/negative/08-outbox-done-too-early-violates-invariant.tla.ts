// Seeded-bug spec: the mutant differs in that the claim already marks the message as done (exit 12).
// Bounds: one message, two relays, a clock from 0 to 3, a lease of 1, at most three claims; each relay can crash, be late or report an error at any point. Unmodeled: several messages and their order, attempts and dead letters, a consumer that crashes (its inbox entry and its effect are one transaction).
// Implementation: technologies/nestjs/examples/lib/08-outbox.ts (claim, settle, consume).
import {
  claim,
  consume,
  newRow,
  settle,
  type Consumer,
  type OutboxRow,
} from './mutants/08-outbox-done-too-early.ts';

let row: OutboxRow = newRow;
let consumer: Consumer = { inbox: [], effects: 0 };
let now = 0;
// The token that each relay holds; 0 means none. A relay does not know that its lease has ended.
let first = 0;
let second = 0;
let oldReportCounted = false;

export const tick = () => {
  if (now < 3) now += 1;
};

export const take = (relay: 'first' | 'second') => {
  if (row.token === 3 || (relay === 'first' ? first : second) !== 0) return;
  const mine = claim(row, now, 1);
  if (!mine) return;
  row = mine;
  if (relay === 'first') first = mine.token;
  else second = mine.token;
};

export const deliver = (relay: 'first' | 'second') => {
  if ((relay === 'first' ? first : second) !== 0) consumer = consume(consumer, 1);
};

export const report = (relay: 'first' | 'second') => {
  const token = relay === 'first' ? first : second;
  if (token === 0) return;
  // A relay reports success only after a delivery.
  const next = settle(row, token, consumer.effects > 0);
  if (token !== row.token && next.state !== row.state) oldReportCounted = true;
  row = next;
  if (relay === 'first') first = 0;
  else second = 0;
};

export const crash = (relay: 'first' | 'second') => {
  if (relay === 'first') first = 0;
  else second = 0;
};

// Invariant: [Module 08 §5](../../../modules/08-persistence-transactions-and-outbox.md#5-the-outbox) — a message has at most one effect.
export const oneEffect = (): boolean => consumer.effects <= 1;

// Invariant: [Module 08 §5](../../../modules/08-persistence-transactions-and-outbox.md#5-the-outbox) — a message that is done has had its effect.
export const doneMeansDelivered = (): boolean => row.state !== 'done' || consumer.effects > 0;

// Invariant: [Module 08 §5](../../../modules/08-persistence-transactions-and-outbox.md#5-the-outbox) — a report from an old claim changes nothing.
export const oldReportsAreIgnored = (): boolean => !oldReportCounted;
