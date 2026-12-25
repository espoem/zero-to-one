// Seeded-bug spec: the mutant differs in that begin() stores the token before the documents are copied (exit 12).
// Bounds: two keys, at most three writes or deletes, two crashes, also during the first copy; all orders. Unmodeled: several consumers, a log that is too short, changes in a transaction.
// Implementation: technologies/mongodb/examples/lib/10-projection.ts (Projection).
import {
  type Change,
  ProjectionBug as Projection,
} from './mutants/10-projection-token-before-copy.ts';

type Key = 'a' | 'b';

let projection = new Projection();
let log: readonly Change[] = [];
let a = 0;
let b = 0;
let phase = 0;
let crashes = 0;

const documents = (): Record<string, number> => ({
  ...(a > 0 ? { a } : {}),
  ...(b > 0 ? { b } : {}),
});

export const write = (key: Key, remove: boolean) => {
  if (log.length === 3) return;
  const value = remove ? 0 : log.length + 1;
  log = [...log, { key, value: remove ? undefined : value }];
  if (key === 'a') a = value;
  else b = value;
};

export const begin = () => {
  if (phase !== 0) return;
  projection.begin(log.length);
  phase = 1;
};

export const load = () => {
  if (phase !== 1) return;
  projection.load(documents());
  phase = 2;
};

export const receive = () => {
  if (phase === 2) projection.receive(log);
};

export const apply = () => {
  projection.apply();
};

export const save = () => {
  if (phase === 2) projection.save();
};

export const crash = () => {
  if (phase === 0 || crashes === 2) return;
  projection.crash();
  phase = projection.hasToken ? 2 : 0;
  crashes += 1;
};

// Invariant: [Module 10 §3](../../../modules/10-change-streams-and-time-series.md#3-a-copy-that-stays-current) — a copy that has applied all changes equals the collection.
export const currentCopyIsRight = (): boolean =>
  phase !== 2 ||
  !projection.isCurrent(log) ||
  ((projection.documents['a'] ?? 0) === a && (projection.documents['b'] ?? 0) === b);
