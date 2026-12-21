// Seeded-bug spec: popFront forgets to repoint the successor prev link, so a later pushBack splices after a removed node, so chainMatchesModel must be violated (exit 12).
// Bounds: values in {"a", "b"}, operations pushBack and popFront, at most 4 operations, list length <= 4.
// Unmodeled: arbitrary interior insertion and removal (the list exposes only pushBack and popFront).
// Implementation: algorithms/dsa/examples/lib/02-linear-structures-and-deque.ts (SentinelLinkedList).
import { SentinelLinkedList } from './mutants/sentinel-list-prev-bug.ts';

let list = new SentinelLinkedList<string>();
let model: string[] = [];
let diverged = false;
let steps = 0;

export const pushBack = (item: 'a' | 'b') => {
  if (steps >= 4) return;
  list.pushBack(item);
  model = [...model, item];
  steps += 1;
};

export const popFront = () => {
  if (steps >= 4) return;
  const got = list.popFront();
  if (got !== model[0]) diverged = true;
  model = model.slice(1);
  steps += 1;
};

// Invariant: [Module 02 §4](../../../modules/02-linear-structures-and-memory-layout.md#the-sentinel-dummy-headtail-pattern) — the circular sentinel chain lists exactly the logical sequence,
// so the empty list needs no special case and the length counter matches the chain.
export const chainMatchesModel = (): boolean => {
  const items = list.toArray();
  return (
    !diverged &&
    list.length === model.length &&
    items.length === model.length &&
    items.every((x, i) => x === model[i])
  );
};
