// Seeded-bug spec: a failed allocation is charged, so the usage exceeds the limit (exit 12).
// Bounds: one group with a limit of 4 units, allocations and releases of 1 to 3 units, at most 2 OOM kills.
// Unmodeled: swap, page reclaim, the memory that the kernel gets back from a killed process, memory.oom.group, and limits of parent groups.
// Implementation: technologies/containers/examples/ts/lib/containers-model.ts (MemoryCgroupController).
import { MemoryCgroupController } from './mutants/memory-cgroup-charges-failure.ts';

let cgroup = new MemoryCgroupController(4);
let held = 0;
let kills = 0;
let wrongAnswer = false;

export const allocate = (units: 1 | 2 | 3) => {
  if (kills >= 2) return;
  const fits = held + units <= 4;
  const result = cgroup.allocate(units);
  if (fits) held += units;
  else kills += 1;
  const { success, oomKilled, exitCode } = result;
  if (success !== fits || oomKilled === fits || exitCode !== (fits ? 0 : 137)) wrongAnswer = true;
};

export const free = (units: 1 | 2 | 3) => {
  if (units > held) return;
  cgroup.free(units);
  held -= units;
};

// Invariant: [Module 03 §2.1](../../../../modules/03-cgroups-v2.md#21-the-memory-controller-memory)
// An allocation succeeds exactly when it fits into the memory that is free at this moment. Otherwise it ends with an OOM kill, exit 137, and one more oom_kill.
export const memoryLimitOomBoundaryHolds = (): boolean => !wrongAnswer && cgroup.oomKills === kills;

// Invariant: [Module 03 §2.1](../../../../modules/03-cgroups-v2.md#21-the-memory-controller-memory)
// The charged memory is what the processes hold, and it never exceeds memory.max.
export const usageStaysBelowTheLimit = (): boolean =>
  cgroup.currentBytes === held && cgroup.currentBytes <= cgroup.limitBytes;
