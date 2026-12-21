// Seeded-bug spec: push records the pushed value instead of the running minimum, so minMatchesModel must be violated (exit 12).
// Bounds: pushed values in {-1, 0, 1}, operations push and pop, at most 4 operations, stack depth <= 4.
// Unmodeled: values outside {-1, 0, 1}; pop on an empty stack is exercised and must keep min() undefined.
// Implementation: algorithms/dsa/examples/lib/02b-queues-and-min-stack.ts (MinStack).
import { MinStack } from './mutants/min-stack-shadow-bug.ts';

let stack = new MinStack();
let model: number[] = [];
let steps = 0;

export const push = (x: -1 | 0 | 1) => {
  if (steps >= 4) return;
  stack.push(x);
  model = [...model, x];
  steps += 1;
};

export const pop = () => {
  if (steps >= 4) return;
  stack.pop();
  model = model.slice(0, -1);
  steps += 1;
};

// Invariant: [Module 02 §8.2](../../../modules/02-linear-structures-and-memory-layout.md#82-a-stack-that-reports-its-minimum-in-o1) — mins[i] = min(data[0..i]), so min() is the minimum of the live stack.
export const minMatchesModel = (): boolean =>
  model.length === 0 ? stack.min() === undefined : stack.min() === Math.min(...model);
