// Seeded-bug spec: in the mutant the reader runs past open transactions (exit 12).
// Bounds: one transactional producer that restarts at most once, one plain producer, at most four data records in total, one reader. Unmodeled: several partitions, consumer offsets, transaction timeouts, the coordinator, and calls of the old instance after the restart.
// Implementation: technologies/kafka/examples/lib/06-transactional-log.ts (TransactionalLog).
import { TransactionalLogNoStableOffset as TransactionalLog } from './mutants/06-transactional-log-no-stable-offset.ts';

let log = new TransactionalLog();
let epoch = log.init(1);
let restarts = 0;
let sent = 0;
let pending: string[] = [];
let committed: string[] = [];
let aborted: string[] = [];
let position = 0;
let seen: string[] = [];

export const appendPlain = () => {
  if (sent >= 4) return;
  log.append(String(sent));
  committed.push(String(sent));
  sent += 1;
};

export const send = () => {
  if (sent >= 4) return;
  log.appendInTransaction(1, epoch, String(sent));
  pending.push(String(sent));
  sent += 1;
};

export const end = (result: 'commit' | 'abort') => {
  if (pending.length === 0) return;
  log.end(1, epoch, result);
  if (result === 'commit') committed.push(...pending);
  else aborted.push(...pending);
  pending = [];
};

export const restart = () => {
  if (restarts >= 1) return;
  restarts += 1;
  epoch = log.init(1);
  aborted.push(...pending);
  pending = [];
};

export const read = () => {
  const result = log.readCommitted(position);
  seen.push(...result.values);
  position = result.position;
};

// Invariant: [Module 06 §3](../../../modules/06-transactions-and-exactly-once-processing.md#3-reading-only-committed-records) — the reader never gets a record of an open or aborted transaction.
export const onlyCommittedRecordsAreRead = (): boolean =>
  seen.every((value) => committed.includes(value) && !aborted.includes(value));

// Invariant: [Module 06 §3](../../../modules/06-transactions-and-exactly-once-processing.md#3-reading-only-committed-records) — the reader never moves past a committed record without delivering it.
export const noCommittedRecordIsSkipped = (): boolean =>
  committed.every((value) => {
    const offset = log.entries.findIndex((entry) => entry.kind === 'data' && entry.value === value);
    return offset >= position || seen.includes(value);
  });
