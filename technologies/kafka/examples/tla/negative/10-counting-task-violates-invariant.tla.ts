// Seeded-bug spec: the mutant writes state changes before the input offset is committed (exit 12).
// Bounds: an input of three records with two keys, commits at any moment and at most two crashes. Unmodeled: a commit that fails halfway, compaction of the changelog, output topics and a second instance of the task.
// Implementation: technologies/kafka/examples/lib/10-counting-task.ts (CountingTask).
import { CountingTaskEarlyChangelog as CountingTask } from './mutants/10-counting-task-early-changelog.ts';

const input = ['a', 'b', 'a'];

let task = new CountingTask(input);
let crashes = 0;

export const process = () => {
  task.process();
};

export const commit = () => {
  task.commit();
};

export const crash = () => {
  if (crashes === 2) return;
  crashes += 1;
  task.restart();
};

// Invariant: [Module 10 §3](../../../modules/10-kafka-streams.md#3-state-that-survives-a-crash) — the state contains each record before the current offset exactly once.
export const stateMatchesOffset = (): boolean =>
  ['a', 'b'].every(
    (key) =>
      task.count(key) === input.slice(0, task.offset).filter((other) => other === key).length,
  );
