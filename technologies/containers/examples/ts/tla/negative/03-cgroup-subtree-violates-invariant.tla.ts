// Seeded-bug spec: enableSubtreeController skips the no-internal-processes guard, so cgroupSubtreeEnableBoundaryHolds must fail (exit 12).
// Bounds: target in {root, active-nonroot, cleared-nonroot}; at most 2 enable attempts per run.
// Unmodeled: multi-level controller inheritance, threaded cgroup mode, process migration between cgroups, and concurrent writers to cgroup.procs.
// Implementation: technologies/containers/examples/ts/lib/containers-model.ts (enableSubtreeController).
import {
  createCgroupV2Tree,
  enableSubtreeController,
  type CgroupV2Node,
} from './mutants/cgroup-subtree-bug.ts';

type Target = 'root' | 'active-nonroot' | 'cleared-nonroot';

let lastTarget: 'none' | Target = 'none';
let resultKind: 'unset' | 'success' | 'ebusy' | 'other' = 'unset';
let steps: 0 | 1 | 2 = 0;

const nodeFor = (target: Target): CgroupV2Node => {
  if (target === 'root') return createCgroupV2Tree();
  return {
    path: '/docker/container-a',
    controllers: new Set(['cpu', 'memory', 'io']),
    subtreeControl: new Set<string>(),
    procs: new Set<number>(target === 'active-nonroot' ? [1234] : []),
    children: new Map(),
  };
};

export const enableController = (target: Target) => {
  if (steps >= 2) return;
  const result = enableSubtreeController(nodeFor(target), 'cpu');
  lastTarget = target;
  resultKind = result.success ? 'success' : result.error?.includes('EBUSY') ? 'ebusy' : 'other';
  steps = (steps + 1) as 0 | 1 | 2;
};

// Invariant: [Module 03 §1.3](../../../../modules/03-cgroups-v2.md#13-core-invariants-of-cgroups-v2)
// Enabling a subtree controller succeeds on root and on a non-root cgroup with empty cgroup.procs, and fails EBUSY when the non-root cgroup still holds processes.
export const cgroupSubtreeEnableBoundaryHolds = (): boolean => {
  if (lastTarget === 'root') return resultKind === 'success';
  if (lastTarget === 'active-nonroot') return resultKind === 'ebusy';
  if (lastTarget === 'cleared-nonroot') return resultKind === 'success';
  return true;
};
