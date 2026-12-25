import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { ReplicaSet } from './lib/08-replica-set.ts';

/** Three members; member 0 is the primary of term 1. */
function started(): ReplicaSet {
  const set = new ReplicaSet(3);
  assert.equal(set.elect(0, [1, 2]), true);
  return set;
}

test('a write that only the old primary has is undone when it returns', () => {
  const set = started();
  set.write(0);
  assert.equal(set.confirmed(0), 0);
  set.elect(1, [2]);
  set.write(1);
  assert.equal(set.sync(0, 1), 1);
  assert.deepEqual(set.member(0), { term: 2, primary: false, log: [2] });
});

test('a member that misses a confirmed write cannot become primary', () => {
  const set = started();
  set.write(0);
  set.sync(1, 0);
  assert.equal(set.confirmed(0), 1);
  assert.equal(set.elect(2, [0, 1]), false);
  assert.equal(set.elect(1, [2]), false); // it has lost time: the failed election used term 2
  assert.equal(set.elect(1, [2]), true);
});

test('one of three members cannot elect itself', () => {
  assert.equal(new ReplicaSet(3).elect(0, []), false);
});

test('half of the members are not enough', () => {
  assert.equal(new ReplicaSet(4).elect(0, [1]), false);
  assert.equal(new ReplicaSet(4).elect(0, [1, 2]), true);
});

test('an old primary accepts writes for a while but cannot confirm them', () => {
  const set = started();
  set.elect(1, [2]);
  assert.equal(set.write(0), true);
  assert.equal(set.confirmed(0), 0);
  set.sync(0, 1);
  assert.equal(set.write(0), false);
});

test('a new primary confirms old writes only together with a new one', () => {
  const set = started();
  set.write(0);
  set.elect(0, [1]);
  set.sync(1, 0);
  assert.equal(set.confirmed(0), 0);
  set.write(0);
  set.sync(1, 0);
  assert.equal(set.confirmed(0), 2);
});

test('confirmed writes stay on more than half of the members', () => {
  const member = fc.nat({ max: 4 });
  const step = fc.record({
    action: fc.constantFrom('elect', 'write', 'sync', 'sync'),
    id: member,
    others: fc.uniqueArray(member, { minLength: 1 }),
  });
  fc.assert(
    fc.property(fc.array(step, { maxLength: 60 }), (steps) => {
      const set = new ReplicaSet(5);
      let safe: readonly number[] = [];
      for (const { action, id, others } of steps) {
        const reachable = others.filter((other) => other !== id);
        if (action === 'elect') set.elect(id, reachable);
        if (action === 'write') set.write(id);
        if (action === 'sync') set.sync(id, others[0]!);
        for (const primary of [0, 1, 2, 3, 4]) {
          const confirmed = set.member(primary).log.slice(0, set.confirmed(primary));
          if (confirmed.length > safe.length) safe = confirmed;
        }
        const holders = [0, 1, 2, 3, 4].filter((other) =>
          safe.every((term, index) => set.member(other).log[index] === term),
        );
        assert.ok(holders.length >= 3);
      }
    }),
  );
});
