// Seeded-bug spec: the mutant differs in that elect() gives a vote also to a candidate that misses writes (exit 12).
// Bounds: three members, terms 0..3, at most two writes; any two members can talk at any time. Unmodeled: time, heartbeats, priorities, catching up after an election, changes of the configuration.
// Implementation: technologies/mongodb/examples/lib/08-replica-set.ts (ReplicaSet).
import { ReplicaSetBug as ReplicaSet } from './mutants/08-replica-set-any-log.ts';

type Id = 0 | 1 | 2;

let set = new ReplicaSet(3);
let writes = 0;
let safe: readonly number[] = [];
let winners: readonly number[] = [];

export const elect = (candidate: Id, voter: Id) => {
  const next = set.member(candidate).term + 1;
  if (candidate === voter || next > 3) return;
  if (set.elect(candidate, [voter])) winners = [...winners, next];
};

export const write = (id: Id) => {
  if (writes < 2 && set.write(id)) writes += 1;
};

export const sync = (id: Id, source: Id) => {
  if (id !== source) set.sync(id, source);
};

export const confirm = (id: Id) => {
  const confirmed = set.member(id).log.slice(0, set.confirmed(id));
  if (confirmed.length > safe.length) safe = confirmed;
};

const holds = (id: Id): number =>
  safe.every((term, index) => set.member(id).log[index] === term) ? 1 : 0;

// Invariant: [Module 08 §3](../../../modules/08-replication.md#3-elections) — a confirmed write stays on more than half of the members.
export const confirmedWritesStay = (): boolean => holds(0) + holds(1) + holds(2) >= 2;

// Invariant: [Module 08 §3](../../../modules/08-replication.md#3-elections) — each term has at most one primary.
export const onePrimaryInATerm = (): boolean =>
  winners.every((term, index) => winners.indexOf(term) === index);
