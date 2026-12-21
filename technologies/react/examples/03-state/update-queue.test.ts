import { describe, expect, test } from 'vitest';
import fc from 'fast-check';
import {
  applyOpsInOrder,
  createUpdateQueue,
  enqueueUpdate,
  processUpdateQueue,
  type UpdateLane,
  type UpdateOp,
} from '../lib/03-update-queue.ts';

describe('PROCESS-QUEUE and lane rebasing (model of Module 03 §3.2–3.3)', () => {
  test('an urgent render skips a transition update and keeps it in the base queue', () => {
    let queue = createUpdateQueue(0);
    queue = enqueueUpdate(queue, 'transition', 'inc');
    queue = enqueueUpdate(queue, 'sync', 'double');

    const urgent = processUpdateQueue(queue, ['sync']);
    expect(urgent.memoized).toBe(0); // *2 applied to the base state 0; +1 skipped
    expect(urgent.pending).toEqual([]);
    expect(urgent.baseQueue).toEqual([
      { lane: 'transition', op: 'inc' },
      { lane: 'no-lane', op: 'double' },
    ]);

    const transition = processUpdateQueue(urgent, ['sync', 'transition']);
    expect(transition.memoized).toBe(2); // (0 + 1) * 2 in enqueue order
    expect(transition.baseQueue).toEqual([]);
  });

  test('a render that includes every lane equals applying the updates in enqueue order', () => {
    let queue = createUpdateQueue(3);
    queue = enqueueUpdate(queue, 'transition', 'inc');
    queue = enqueueUpdate(queue, 'sync', 'inc');
    queue = enqueueUpdate(queue, 'transition', 'double');

    const rendered = processUpdateQueue(queue, ['sync', 'transition']);
    expect(rendered.memoized).toBe(applyOpsInOrder(3, ['inc', 'inc', 'double']));
    expect(rendered.baseState).toBe(rendered.memoized);
    expect(rendered.baseQueue).toEqual([]);
  });

  test('property: the final rebase is independent of the priority schedule', () => {
    const schedules: UpdateLane[][] = [['sync'], ['transition'], ['sync', 'transition']];
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom<UpdateOp>('inc', 'double'), { maxLength: 12 }),
        fc.array(fc.constantFrom<UpdateLane>('sync', 'transition'), { maxLength: 12 }),
        fc.array(fc.integer({ min: 0, max: 2 }), { maxLength: 12 }),
        (ops, lanes, schedule) => {
          let queue = createUpdateQueue(1);
          ops.forEach((op, i) => {
            queue = enqueueUpdate(queue, lanes[i] ?? 'sync', op);
          });
          // Run several partial renders (only lanes from `sync`/`transition`), then a full render.
          for (const idx of schedule) {
            queue = processUpdateQueue(queue, schedules[idx]!);
          }
          const full = processUpdateQueue(queue, ['sync', 'transition']);
          return full.memoized === applyOpsInOrder(1, ops);
        },
      ),
    );
  });
});
