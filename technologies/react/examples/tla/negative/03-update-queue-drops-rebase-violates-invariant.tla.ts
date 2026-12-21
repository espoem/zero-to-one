// Expected failure: exit 12 (violates fullyRenderedStateMatchesEnqueueOrder because the mutant drops the rebase clone of the sync double update).
// Bounds: update ops {'inc', 'double'}, lanes {'sync', 'transition'}; at most 3 enqueued updates and at most 5 actions total; process lanes in {'sync', 'transition', 'both'}. Unmodeled: eager-state bailout, updater functions other than two arithmetic ops, circular pending-list pointers, StrictMode double invocation, and concurrent rendering timing.
// Implementation: technologies/react/examples/lib/03-update-queue.ts (enqueueUpdate, processUpdateQueue).
import {
  applyOpsInOrder,
  createUpdateQueue,
  enqueueUpdate,
  processUpdateQueue,
  type UpdateLane,
  type UpdateOp,
  type UpdateQueueState,
} from './mutants/03-update-queue-drops-rebase-clone-bug.ts';

let queue: UpdateQueueState = createUpdateQueue(0);
let ops: UpdateOp[] = [];
let lastAction: 'init' | 'enqueue' | 'process' = 'init';
let steps = 0;

export const enqueue = (lane: UpdateLane, op: UpdateOp) => {
  if (steps >= 5 || ops.length >= 3) return;
  queue = enqueueUpdate(queue, lane, op);
  ops = [...ops, op];
  lastAction = 'enqueue';
  steps += 1;
};

export const process = (lanes: 'sync' | 'transition' | 'both') => {
  if (steps >= 5) return;
  const renderLanes: UpdateLane[] = lanes === 'both' ? ['sync', 'transition'] : [lanes];
  queue = processUpdateQueue(queue, renderLanes);
  lastAction = 'process';
  steps += 1;
};

// Invariant: [Module 03 §3.3](../../../modules/03-state-hooks-and-closures.md#33-rebasing-why-updaters-must-be-pure) — once every lane has been rendered and no update is left in the base or pending queue, the state equals applying all updates in enqueue order.
export const fullyRenderedStateMatchesEnqueueOrder = (): boolean =>
  queue.pending.length > 0 ||
  queue.baseQueue.length > 0 ||
  queue.memoized === applyOpsInOrder(0, ops);

// Invariant: [Module 03 §3.2](../../../modules/03-state-hooks-and-closures.md#32-processing-the-queue-during-render) — processing a render drains the pending queue into the base queue and memoized state, never leaving pending updates behind.
export const processDrainsPendingQueue = (): boolean =>
  lastAction !== 'process' || queue.pending.length === 0;
