// Seeded-bug spec: pop returns the top value but never advances top, so lifoOrder must be violated (exit 12).
// Bounds: values in {"a", "b"}, operations push and pop, at most 4 operations, single logical thread.
// Unmodeled: real interleavings and ABA (the class emulates CAS sequentially; ABA is a prose-level boundary).
// Implementation: algorithms/dsa/examples/lib/14-concurrency-and-interview.ts (TreiberStack).
import { TreiberStack } from './mutants/treiber-stack-pop-bug.ts';

let stack = new TreiberStack<string>();
let model: string[] = [];
let diverged = false;
let steps = 0;

export const push = (value: 'a' | 'b') => {
  if (steps >= 4) return;
  stack.push(value);
  model = [...model, value];
  steps += 1;
};

export const pop = () => {
  if (steps >= 4) return;
  const got = stack.pop();
  const want = model.length === 0 ? null : model[model.length - 1];
  if (got !== want) diverged = true;
  model = model.slice(0, -1);
  steps += 1;
};

// Invariant: [Module 14 §2.2](../../../modules/14-parallel-algorithms-concurrency-and-interview-execution.md#2-lock-free-treiber-stack) — each successful CAS publishes a new top, so pops return values in LIFO order
// and isEmpty agrees with the model.
export const lifoOrder = (): boolean => !diverged && stack.isEmpty() === (model.length === 0);
