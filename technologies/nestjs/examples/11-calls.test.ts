import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { begin, disconnect, finish, noCalls } from './lib/11-calls.ts';

test('an answer after the timeout is ignored', () => {
  const { calls, id } = begin(noCalls);
  const timedOut = finish(calls, id);
  assert.equal(timedOut.known, true);
  assert.equal(finish(timedOut.calls, id).known, false);
});

test('an answer from before a lost connection does not end a new call', () => {
  const old = begin(noCalls);
  const { calls, lost } = disconnect(old.calls);
  assert.deepEqual(lost, [old.id]);
  assert.equal(finish(begin(calls).calls, old.id).known, false);
});

test('each call ends exactly once, in any order', () => {
  const action = fc.oneof(fc.constant('call'), fc.constant('disconnect'), fc.nat({ max: 20 }));
  fc.assert(
    fc.property(fc.array(action, { maxLength: 60 }), (actions) => {
      let calls = noCalls;
      const ends = new Map<number, number>();
      const end = (id: number): Map<number, number> => ends.set(id, (ends.get(id) ?? 0) + 1);
      for (const what of [...actions, 'disconnect']) {
        if (what === 'call') {
          ({ calls } = begin(calls));
        } else if (what === 'disconnect') {
          const next = disconnect(calls);
          next.lost.forEach(end);
          ({ calls } = next);
        } else {
          const next = finish(calls, Number(what));
          if (next.known) end(Number(what));
          ({ calls } = next);
        }
      }
      assert.equal(ends.size, calls.lastId);
      assert.ok([...ends.values()].every((times) => times === 1));
    }),
  );
});
