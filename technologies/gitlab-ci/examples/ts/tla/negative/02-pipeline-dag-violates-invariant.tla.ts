// Seeded-bug spec: buildPipelineDAG always reports hasCycle=false, so dagOrderAndCyclesSound must fail (exit 12).
// Bounds: 3 jobs (a, b, c), optional needs edges toggled among (b needs a), (c needs b), (a needs c), (c needs a), at most 3 toggles.
// Unmodeled: >3 jobs, missing non-optional needs (throw case), stage barriers, rules pruning, and runtime job execution state.
// Implementation: technologies/gitlab-ci/examples/ts/lib/gitlab-ci-model.ts (buildPipelineDAG).
import { buildPipelineDAG, type JobDefinition } from './mutants/pipeline-dag-bug.ts';

let bNeedsA = false;
let cNeedsB = false;
let aNeedsC = false;
let cNeedsA = false;
let steps = 0;

export const toggleEdge = (edge: 'ba' | 'cb' | 'ac' | 'ca') => {
  if (steps >= 3) return;
  if (edge === 'ba') bNeedsA = !bNeedsA;
  else if (edge === 'cb') cNeedsB = !cNeedsB;
  else if (edge === 'ac') aNeedsC = !aNeedsC;
  else cNeedsA = !cNeedsA;
  steps += 1;
};

const currentJobs = (): Record<string, JobDefinition> => ({
  a: { name: 'a', needs: aNeedsC ? ['c'] : [] },
  b: { name: 'b', needs: bNeedsA ? ['a'] : [] },
  c: {
    name: 'c',
    needs: cNeedsB && cNeedsA ? ['b', 'a'] : cNeedsB ? ['b'] : cNeedsA ? ['a'] : [],
  },
});

const respectsEdge = (order: string[], dep: string, target: string): boolean =>
  order.indexOf(dep) < order.indexOf(target);

// Invariant: [Module 02 §1.2](../../../../modules/02-gitlab-ci-execution-model-and-dag.md#12-the-asynchronous-directed-acyclic-graph-dag-model)
// Acyclic graphs produce a full topological order respecting every needs edge; cyclic
// graphs set hasCycle=true and partition all 3 jobs into disjoint order and cycleNodes sets.
export const dagOrderAndCyclesSound = (): boolean => {
  const res = buildPipelineDAG(currentJobs());
  const expectedCycle = (aNeedsC && cNeedsB && bNeedsA) || (aNeedsC && cNeedsA);
  if (res.hasCycle !== expectedCycle) return false;
  if (res.hasCycle) {
    if (res.cycleNodes.length === 0) return false;
    if (res.executionOrder.length + res.cycleNodes.length !== 3) return false;
    for (const node of res.cycleNodes) {
      if (res.executionOrder.includes(node)) return false;
    }
    return true;
  }
  if (res.executionOrder.length !== 3 || res.cycleNodes.length !== 0) return false;
  if (bNeedsA && !respectsEdge(res.executionOrder, 'a', 'b')) return false;
  if (cNeedsB && !respectsEdge(res.executionOrder, 'b', 'c')) return false;
  if (aNeedsC && !respectsEdge(res.executionOrder, 'c', 'a')) return false;
  if (cNeedsA && !respectsEdge(res.executionOrder, 'a', 'c')) return false;
  return true;
};
