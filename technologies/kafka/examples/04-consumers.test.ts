import assert from 'node:assert/strict';
import test from 'node:test';
import fc from 'fast-check';
import { rangeAssign, stickyAssign, type Assignment } from './lib/04-assignors.ts';
import { CommitTracker } from './lib/04-commit-tracker.ts';

const memberNames = fc.uniqueArray(fc.constantFrom('a', 'b', 'c', 'd', 'e', 'f'), { minLength: 1 });

function assertBalanced(assignment: Assignment, partitions: number): void {
  const owned = [...assignment.values()].flat().toSorted((a, b) => a - b);
  assert.deepEqual(
    owned,
    Array.from({ length: partitions }, (_, p) => p),
  );
  const sizes = [...assignment.values()].map((p) => p.length);
  assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1);
}

const owners = (assignment: Assignment) =>
  new Map([...assignment].flatMap(([member, partitions]) => partitions.map((p) => [p, member])));

test('every partition has exactly one owner and shares differ by at most one', () => {
  fc.assert(
    fc.property(memberNames, memberNames, fc.nat(20), (before, after, partitions) => {
      const previous = rangeAssign(before, partitions);
      assertBalanced(previous, partitions);
      assertBalanced(rangeAssign(after, partitions), partitions);
      assertBalanced(stickyAssign(previous, after, partitions), partitions);
    }),
  );
});

test('sticky assignment moves the smallest possible number of partitions', () => {
  fc.assert(
    fc.property(memberNames, memberNames, fc.nat(20), (before, after, partitions) => {
      const previous = rangeAssign(before, partitions);
      const next = stickyAssign(previous, after, partitions);
      const old = owners(previous);
      const kept = [...owners(next)].filter(([p, member]) => old.get(p) === member).length;
      // Oracle: a balanced assignment has `remainder` shares of size + 1. Give them to the members
      // that can use them, and each member keeps at most min(owned, share).
      const share = Math.floor(partitions / after.length);
      const remainder = partitions % after.length;
      const owned = after.map((m) => previous.get(m)?.length ?? 0);
      const base = owned.reduce((sum, n) => sum + Math.min(n, share), 0);
      const extra = Math.min(remainder, owned.filter((n) => n > share).length);
      assert.equal(kept, base + extra);
    }),
  );
});

test('one new member moves two of six partitions when sticky and three with range', () => {
  const before = rangeAssign(['a', 'b'], 6);
  const moved = (next: Assignment) =>
    [...owners(next)].filter(([p, member]) => owners(before).get(p) !== member).length;
  assert.equal(moved(stickyAssign(before, ['a', 'b', 'c'], 6)), 2);
  assert.equal(moved(rangeAssign(['a', 'b', 'c'], 6)), 3);
});

test('range gives the first member the extra partition of every topic', () => {
  const perTopic = Array.from({ length: 10 }, () => rangeAssign(['a', 'b'], 3));
  const total = (member: string) =>
    perTopic.reduce((sum, assignment) => sum + assignment.get(member)!.length, 0);
  assert.deepEqual([total('a'), total('b')], [20, 10]);
});

test('the committed position never passes an unfinished record', () => {
  const run = fc
    .uniqueArray(fc.nat(40), { minLength: 1, maxLength: 12 })
    .map((offsets) => offsets.toSorted((a, b) => a - b))
    .chain((offsets) =>
      fc.record({
        offsets: fc.constant(offsets),
        order: fc.shuffledSubarray(offsets, { minLength: 0 }),
      }),
    );
  fc.assert(
    fc.property(run, ({ offsets, order }) => {
      const tracker = new CommitTracker(0);
      for (const offset of offsets) tracker.start(offset);
      const finished = new Set<number>();
      for (const offset of order) {
        tracker.finish(offset);
        finished.add(offset);
        const open = offsets.find((o) => !finished.has(o));
        const lastDone = offsets.filter((o) => open === undefined || o < open).at(-1);
        assert.equal(tracker.position, lastDone === undefined ? 0 : lastDone + 1);
      }
    }),
  );
});

test('one slow record holds the commit back and then releases all finished ones', () => {
  const tracker = new CommitTracker(10);
  for (const offset of [10, 11, 12]) tracker.start(offset);
  tracker.finish(11);
  tracker.finish(12);
  assert.equal(tracker.position, 10);
  tracker.finish(10);
  assert.equal(tracker.position, 13);
});

test('a record that was never started cannot be finished', () => {
  assert.throws(() => new CommitTracker(0).finish(0), /not in progress/);
});
