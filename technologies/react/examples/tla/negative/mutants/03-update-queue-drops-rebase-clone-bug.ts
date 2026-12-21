// Seeded bug: an applied update that followed a skipped update is not cloned into the new base queue, so the rebase loses it.
/**
 * Model of React's hook update queue and lane-filtered rebasing (Module 03 §3.2–3.3).
 *
 * The real implementation lives in `updateReducer` inside react-dom; this reduced queue keeps
 * the parts that explain its observable behaviour: updates are appended in enqueue order,
 * a render applies only the updates whose lane it includes, skipped updates stay in a base
 * queue, and every applied update that follows a skipped update is cloned into the base queue
 * with lane `no-lane` so the next render can replay the history in enqueue order.
 */
export type UpdateLane = 'sync' | 'transition';
export type QueuedLane = UpdateLane | 'no-lane';
export type UpdateOp = 'inc' | 'double';

export interface QueuedUpdate {
  lane: QueuedLane;
  op: UpdateOp;
}

export interface UpdateQueueState {
  /** State before the first skipped update in `baseQueue` (React's `hook.baseState`). */
  baseState: number;
  /** Updates skipped by an earlier render plus clones needed to replay them in order. */
  baseQueue: QueuedUpdate[];
  /** Updates enqueued since the last render, in enqueue order. */
  pending: QueuedUpdate[];
  /** State returned by the last processed render (React's `hook.memoizedState`). */
  memoized: number;
}

export function createUpdateQueue(initial: number): UpdateQueueState {
  return { baseState: initial, baseQueue: [], pending: [], memoized: initial };
}

export function applyUpdate(state: number, op: UpdateOp): number {
  return op === 'inc' ? state + 1 : state * 2;
}

export function enqueueUpdate(
  queue: UpdateQueueState,
  lane: UpdateLane,
  op: UpdateOp,
): UpdateQueueState {
  return { ...queue, pending: [...queue.pending, { lane, op }] };
}

function isLaneIncluded(lane: QueuedLane, renderLanes: readonly UpdateLane[]): boolean {
  return lane === 'no-lane' || renderLanes.includes(lane);
}

/**
 * PROCESS-QUEUE from Module 03 §3.2: process `baseQueue ++ pending` against `renderLanes`.
 * The input queue is never mutated.
 */
export function processUpdateQueue(
  queue: UpdateQueueState,
  renderLanes: readonly UpdateLane[],
): UpdateQueueState {
  let state = queue.baseState;
  let newBase = queue.baseState;
  let newBaseQueue: QueuedUpdate[] = [];
  let hasNewBase = false;

  for (const update of [...queue.baseQueue, ...queue.pending]) {
    if (!isLaneIncluded(update.lane, renderLanes)) {
      if (!hasNewBase) {
        newBase = state;
        hasNewBase = true;
      }
      newBaseQueue.push(update);
    } else {
      // seeded bug: the clone of an applied update after a skip is not kept for rebasing
      state = applyUpdate(state, update.op);
    }
  }

  return {
    baseState: newBaseQueue.length === 0 ? state : newBase,
    baseQueue: newBaseQueue,
    pending: [],
    memoized: state,
  };
}

/** Ground-truth oracle: apply every op in enqueue order. */
export function applyOpsInOrder(initial: number, ops: readonly UpdateOp[]): number {
  let state = initial;
  for (const op of ops) state = applyUpdate(state, op);
  return state;
}
