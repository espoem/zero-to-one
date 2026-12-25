import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { enter, leave, newLimiter } from './lib/05-limiter.ts';

test('tasks start in the order of arrival, and no place stays free while a task waits', () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 1, max: 4 }),
      fc.array(fc.option(fc.nat({ max: 9 })), { maxLength: 40 }),
      (limit, steps) => {
        let state = newLimiter(limit);
        let arrived = 0;
        for (const step of steps) {
          const present = [...state.active, ...state.waiting];
          if (step === null) state = enter(state, (arrived += 1));
          else if (present.length > 0) state = leave(state, present[step % present.length]!);

          assert.ok(state.active.length <= limit);
          if (state.waiting.length > 0) assert.equal(state.active.length, limit);
          assert.ok(Math.max(0, ...state.active) < Math.min(Infinity, ...state.waiting));
        }
      },
    ),
  );
});

test('a task that gives up does not take a place from the next one', () => {
  let state = [1, 2, 3].reduce(enter, newLimiter(1));
  state = leave(state, 2);
  assert.deepEqual([state.active, state.waiting], [[1], [3]]);
  assert.deepEqual(leave(state, 1).active, [3]);
});
