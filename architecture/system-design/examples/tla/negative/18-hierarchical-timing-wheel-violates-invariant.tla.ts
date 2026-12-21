// Seeded-bug spec: tick omits level1 cascade, so timingWheelFiresExactlyOnDueTick must fail (exit 12).
// Bounds: wheelSize 2 (two-level capacity 1..3 ticks), delays 1|2|3, up to 2 scheduled tasks (t1, t2), ticks up to 4.
// Unmodeled: wheelSize >2, >2 hierarchical levels, dynamic task cancellation, and >2 concurrent tasks.
// Implementation: architecture/system-design/examples/lib/message-queue-models.ts (HierarchicalTimingWheel).
import { HierarchicalTimingWheel } from './mutants/hierarchical-timing-wheel-bug.ts';

let wheel = new HierarchicalTimingWheel(2);
let currentTick = 0;
let scheduledCount = 0;
let t1Due = -1;
let t1Fired = false;
let t2Due = -1;
let t2Fired = false;
let violation = false;

export const schedule = (delay: 1 | 2 | 3) => {
  if (scheduledCount >= 2 || currentTick >= 1) return;
  const id = scheduledCount === 0 ? 't1' : 't2';
  wheel.schedule(id, delay, 'p');
  if (scheduledCount === 0) {
    t1Due = currentTick + delay;
  } else {
    t2Due = currentTick + delay;
  }
  scheduledCount += 1;
};

export const advanceTick = () => {
  if (currentTick >= 4) return;
  currentTick += 1;
  const due = wheel.tick();
  for (const task of due) {
    if (task.id === 't1') {
      if (t1Fired || currentTick !== t1Due) violation = true;
      t1Fired = true;
    } else if (task.id === 't2') {
      if (t2Fired || currentTick !== t2Due) violation = true;
      t2Fired = true;
    } else {
      violation = true;
    }
  }
  if (t1Due !== -1 && currentTick >= t1Due && !t1Fired) violation = true;
  if (t2Due !== -1 && currentTick >= t2Due && !t2Fired) violation = true;
};

// Invariant: [Module 18 §4.6](../../../modules/18-distributed-message-queue.md#46-delayed--scheduled-messages-hierarchical-timing-wheels-sosp-1987)
// Every scheduled task fires exactly once on its due tick (including level-1 to level-0
// cascades), never early and never dropped when its due tick arrives.
export const timingWheelFiresExactlyOnDueTick = (): boolean => {
  if (violation) return false;
  if (t1Due !== -1 && currentTick >= t1Due && !t1Fired) return false;
  if (t2Due !== -1 && currentTick >= t2Due && !t2Fired) return false;
  return true;
};
