// Seeded-bug spec: the mutant resize ignores head, so after pushBack, pushFront (wrap), pushBack (grow)
// Bounds: initial capacity 1 (forces every push past the first to resize), values in {"a", "b"}, at most 4 operations,
// shadow model is a plain array of length <= 4.
// Unmodeled: capacities above 8, peek after interleaved resizes beyond 4 steps,
// garbage-collection effects of clearing vacated slots.
// Implementation: algorithms/dsa/examples/lib/02-linear-structures-and-deque.ts (CircularDeque).
import { CircularDeque } from './mutants/circular-deque-resize-bug.ts';

let deque = new CircularDeque<string>(1);
let model: string[] = [];
let steps = 0;

export const pushBack = (item: 'a' | 'b') => {
  if (steps >= 4) return;
  deque.pushBack(item);
  model = [...model, item];
  steps += 1;
};

export const pushFront = (item: 'a' | 'b') => {
  if (steps >= 4) return;
  deque.pushFront(item);
  model = [item, ...model];
  steps += 1;
};

export const popFront = () => {
  if (steps >= 4) return;
  const got = deque.popFront();
  const want = model[0];
  model = model.slice(1);
  steps += 1;
  if (got !== want) throw new Error('popFront diverged from the FIFO model');
};

export const popBack = () => {
  if (steps >= 4) return;
  const got = deque.popBack();
  const want = model[model.length - 1];
  model = model.slice(0, -1);
  steps += 1;
  if (got !== want) throw new Error('popBack diverged from the LIFO model');
};

// Invariant: [Module 02 §3](../../../modules/02-linear-structures-and-memory-layout.md#invariants--wrap-around-math) — count matches the logical sequence, both ends match the model,
// and capacity stays a power of two that holds every element.
export const dequeMatchesModel = (): boolean =>
  deque.length === model.length &&
  deque.peekFront() === model[0] &&
  deque.peekBack() === model[model.length - 1] &&
  deque.capacity >= deque.length &&
  (deque.capacity & (deque.capacity - 1)) === 0;
