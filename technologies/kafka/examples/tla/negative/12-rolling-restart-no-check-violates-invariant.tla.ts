// Seeded-bug spec: the mutant checks only that a spare replica exists on paper, not that it is in sync (exit 12).
// Bounds: three brokers, one partition on all of them with a minimum of 2 and one on brokers 1 and 2 with a minimum of 1; every order of stop, start and catching up. Unmodeled: crashes during the restart, leadership, the time that catching up needs.
// Implementation: technologies/kafka/examples/lib/12-rolling-restart.ts (RollingRestart).
import { RollingRestartNoCheck as RollingRestart } from './mutants/12-rolling-restart-no-check.ts';

const partitions = [
  { replicas: [1, 2, 3], minInSync: 2 },
  { replicas: [1, 2], minInSync: 1 },
];
let restart = new RollingRestart(partitions);
// Kept by the spec and not by the class: which brokers lack committed records.
let down: boolean[] = [false, false, false, false];
let started: boolean[] = [false, false, false, false];

export const stop = (id: 1 | 2 | 3) => {
  if (restart.stop(id)) down[id] = true;
};

export const start = (id: 1 | 2 | 3) => {
  restart.start(id);
  if (down[id]) started[id] = true;
};

export const caughtUp = (id: 1 | 2 | 3) => {
  restart.caughtUp(id);
  if (started[id]) down[id] = false;
};

// Invariant: [Module 12 §7](../../../modules/12-operations.md#7-restarts-and-upgrades) — a planned restart never takes a partition below its minimum of replicas in sync.
export const writesStayPossible = (): boolean =>
  partitions.every(
    (partition) => partition.replicas.filter((id) => !down[id]).length >= partition.minInSync,
  );
