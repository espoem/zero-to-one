// Seeded-bug spec: the mutant applies every event without comparing positions (exit 12).
// Bounds: one row with three changes (created, updated, deleted) and at most two restarts that go back to any earlier event. Unmodeled: several rows, large values that are not sent, and a restart of the consumer.
// Implementation: technologies/kafka/examples/lib/09-table-copy.ts (TableCopy).
import { TableCopyLastWins as TableCopy } from './mutants/09-table-copy-last-wins.ts';

const rows = [{ state: 'open' }, { state: 'paid' }, null];

let copy = new TableCopy();
let next = 0;
let newest = -1;
let restarts = 0;

export const deliver = () => {
  if (next === rows.length) return;
  copy.apply({ key: 'o-1', lsn: next, after: rows[next]! });
  if (next > newest) newest = next;
  next += 1;
};

export const restart = (position: 0 | 1 | 2) => {
  if (restarts === 2 || position >= next) return;
  restarts += 1;
  next = position;
};

// Invariant: [Module 09 §6](../../../modules/09-kafka-connect-and-change-data-capture.md#6-delivery-guarantees) — the copy always shows the newest change that has arrived, also while old events are repeated.
export const copyNeverMovesBack = (): boolean =>
  newest < 0 || copy.get('o-1')?.state === rows[newest]?.state;
