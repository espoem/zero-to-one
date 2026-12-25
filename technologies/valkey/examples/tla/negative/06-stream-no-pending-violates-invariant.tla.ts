// Seeded-bug spec: the mutant forgets who has an entry, so the entry of a crashed consumer is lost (exit 12).
// Bounds: two entries, two groups, two consumers in the first group and one in the second, each holds at most one entry, at most two take-overs in all. Unmodeled: idle times (a claim is possible at any moment), trimming, delivery limits, and a server that loses data.
// Implementation: technologies/valkey/examples/lib/06-stream.ts (Stream).
import { StreamBug as Stream } from './mutants/06-stream-no-pending.ts';

type Worker = 0 | 1 | 2;

let stream = new Stream();
stream.createGroup('mail');
stream.createGroup('stats');
stream.add('x');
stream.add('y');
let held: number[] = [0, 0, 0];
let claims = 0;
let handledByMail: boolean[] = [false, false];
let handledByStats: boolean[] = [false, false];

const groupOf = (worker: Worker): string => (worker === 2 ? 'stats' : 'mail');

export const read = (worker: Worker) => {
  if (held[worker] !== 0) return;
  const entry = stream.readNew(groupOf(worker), `w${worker}`, 0, 1)[0];
  if (entry !== undefined) held[worker] = entry.id;
};

export const claim = (worker: Worker) => {
  if (held[worker] !== 0 || claims >= 2) return;
  const entry = stream.claim(groupOf(worker), `w${worker}`, 0, 0, 1)[0];
  if (entry === undefined) return;
  held[worker] = entry.id;
  claims += 1;
};

export const crash = (worker: Worker) => {
  held[worker] = 0;
};

export const finish = (worker: Worker) => {
  const id = held[worker] as number;
  if (id === 0) return;
  if (worker === 2) handledByStats[id - 1] = true;
  else handledByMail[id - 1] = true;
  stream.acknowledgeAndDelete(groupOf(worker), id);
  held[worker] = 0;
};

const safe = (group: string, id: number, handled: boolean): boolean =>
  handled || (stream.has(id) && stream.isNeededBy(group, id));

// Invariant: [Module 06 §4](../../../modules/06-pubsub-streams-and-queues.md#4-consumer-groups) — every entry is handled by the group or still waits for it.
export const noEntryIsLost = (): boolean =>
  safe('mail', 1, handledByMail[0] === true) && safe('mail', 2, handledByMail[1] === true);

// Invariant: [Module 06 §5](../../../modules/06-pubsub-streams-and-queues.md#5-keep-the-stream-short) — deleting in one group takes nothing from the other one.
export const noGroupLosesEntriesOfAnother = (): boolean =>
  safe('stats', 1, handledByStats[0] === true) && safe('stats', 2, handledByStats[1] === true);
