// Seeded-bug spec: MemoryCgroupController accepts over-limit allocations without OOM, so memoryLimitOomBoundaryHolds must fail (exit 12).
// Bounds: request in {small, over}; at most 2 allocation actions per run.
// Unmodeled: free() reclamation, swap, kernel page reclaim, multi-process memory.oom.group kills, and hierarchical memory.max inheritance.
// Implementation: technologies/containers/examples/ts/lib/containers-model.ts (MemoryCgroupController).
import { MemoryCgroupController } from './mutants/memory-cgroup-bug.ts';

type Request = 'small' | 'over';

let lastRequest: 'none' | Request = 'none';
let lastOutcome: 'unset' | 'ok' | 'oom-137' | 'other' = 'unset';
let oomCounter: 'unset' | 'zero' | 'one' | 'many' = 'unset';
let steps: 0 | 1 | 2 = 0;

export const allocateInCgroup = (request: Request) => {
  if (steps >= 2) return;
  const cgroup = new MemoryCgroupController(256);
  const bytes = request === 'small' ? 128 : 512;
  const result = cgroup.allocate(bytes);
  lastRequest = request;
  lastOutcome = result.oomKilled
    ? result.exitCode === 137
      ? 'oom-137'
      : 'other'
    : result.success
      ? 'ok'
      : 'other';
  oomCounter = cgroup.oomKills === 0 ? 'zero' : cgroup.oomKills === 1 ? 'one' : 'many';
  steps = (steps + 1) as 0 | 1 | 2;
};

// Invariant: [Module 03 §2.1](../../../../modules/03-cgroups-v2.md#21-the-memory-controller-memory)
// An allocation above memory.max produces an OOM kill with exit 137 and increments oom_kill once, while a within-limit allocation succeeds with no kill.
export const memoryLimitOomBoundaryHolds = (): boolean => {
  if (lastRequest === 'over') return lastOutcome === 'oom-137' && oomCounter === 'one';
  if (lastRequest === 'small') return lastOutcome === 'ok' && oomCounter === 'zero';
  return true;
};
