import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { ConcurrencyGroup, type GroupOptions } from './lib/concurrency-group.ts';

function play(options: GroupOptions, runs: number): ConcurrencyGroup {
  const group = new ConcurrencyGroup(options);
  for (let run = 1; run <= runs; run += 1) group.arrive(run);
  return group;
}

test('the default keeps the running run and cancels the older waiting run', () => {
  const group = play({ queue: 'single', cancelInProgress: false }, 3);
  assert.equal(group.running, 1);
  assert.deepEqual(group.pending, [3]);
  assert.deepEqual(group.cancelled, [2]);
});

test('cancel-in-progress starts the new run only after the old one has stopped', () => {
  const group = play({ queue: 'single', cancelInProgress: true }, 2);
  assert.equal(group.running, 1);
  group.leave();
  assert.equal(group.running, 2);
  assert.deepEqual(group.cancelled, [1]);
});

test('queue max runs everything in order and cancels only what does not fit', () => {
  const group = play({ queue: 'max', cancelInProgress: false, limit: 2 }, 4);
  assert.deepEqual(group.cancelled, [4]);
  for (let i = 0; i < 3; i += 1) group.leave();
  assert.deepEqual(group.finished, [1, 2, 3]);
});

test('queue max and cancel-in-progress are refused together', () => {
  assert.throws(() => new ConcurrencyGroup({ queue: 'max', cancelInProgress: true }), /exclude/);
});

test('with the default queue, the newest run always gets its turn', () => {
  const events = fc.array(fc.constantFrom('arrive', 'leave'), { maxLength: 30 });
  fc.assert(
    fc.property(events, fc.boolean(), (steps, cancelInProgress) => {
      const group = new ConcurrencyGroup({ queue: 'single', cancelInProgress });
      let newest = 0;
      for (const step of steps) {
        if (step === 'arrive') group.arrive((newest += 1));
        else group.leave();
      }
      group.leave();
      group.leave();
      assert.equal(group.finished.at(-1) ?? 0, newest);
    }),
  );
});
