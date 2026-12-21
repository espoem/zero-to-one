// Expected failure: exit 12 (violates blockingLanesBatchTogether because the mutant returns only the lowest blocking lane instead of all pending blocking lanes).
// Bounds: lanes drawn from {'sync', 'default', 'transitionA', 'transitionB', 'deferred'}; at most 4 enqueue/commit actions from pending = 0. Unmodeled: the other 26 lane bits, hydration/retry/idle lanes, scheduler callback timing, and multi-root interaction.
// Implementation: technologies/react/examples/lib/05-lane-model.ts (getHighestPriorityLanes, mergeLanes, removeLanes).
import {
  Lane,
  SyncUpdateLanes,
  getHighestPriorityLanes,
  lowestSetBit,
  mergeLanes,
  removeLanes,
} from './mutants/05-lanes-splits-blocking-bug.ts';

type LaneName = 'sync' | 'default' | 'transitionA' | 'transitionB' | 'deferred';

const laneMask = (name: LaneName): number => {
  if (name === 'sync') return Lane.SyncLane;
  if (name === 'default') return Lane.DefaultLane;
  if (name === 'transitionA') return 1 << 8;
  if (name === 'transitionB') return 1 << 9;
  return Lane.DeferredLane;
};

let pending = 0;
let steps = 0;

export const enqueueLane = (name: LaneName) => {
  if (steps >= 4) return;
  pending = mergeLanes(pending, laneMask(name));
  steps += 1;
};

export const commitSelected = () => {
  if (steps >= 4) return;
  const selected = getHighestPriorityLanes(pending);
  if (selected === 0) return;
  pending = removeLanes(pending, selected);
  steps += 1;
};

// Invariant: [Module 05 §1.1](../../../modules/05-concurrency-lanes-transitions.md#11-the-lanes-of-react-dom-1931) — when any blocking lane (Sync, InputContinuous, Default) is pending, the next render selects all pending blocking lanes together.
export const blockingLanesBatchTogether = (): boolean => {
  const blocking = pending & SyncUpdateLanes;
  return blocking === 0 || getHighestPriorityLanes(pending) === blocking;
};

// Invariant: [Module 05 §1.1](../../../modules/05-concurrency-lanes-transitions.md#11-the-lanes-of-react-dom-1931) — with no blocking lane pending, the lowest pending transition-update lane renders alone (19.3 untangled transitions), never together with another transition lane.
export const transitionUpdateLanesRenderAlone = (): boolean => {
  const blocking = pending & SyncUpdateLanes;
  if (blocking !== 0 || pending === 0) return true;
  const lowest = lowestSetBit(pending);
  if ((lowest & Lane.TransitionUpdateLanes) === 0) return true;
  return getHighestPriorityLanes(pending) === lowest;
};
