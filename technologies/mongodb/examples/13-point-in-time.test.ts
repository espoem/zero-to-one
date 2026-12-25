import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { type Documents, type Entry, restore } from './lib/13-point-in-time.ts';

const EMPTY = { documents: new Map<string, number>(), started: 0, ended: 0 };

test('a restore stops just before the mistake', () => {
  const log = [
    { time: 1, key: 'a', value: 10 },
    { time: 2, key: 'b', value: 20 },
    { time: 3, key: 'a', value: undefined },
  ];
  const backup = { documents: new Map([['a', 10]]), started: 1, ended: 1 };
  assert.deepEqual(
    restore(backup, log, 2),
    new Map([
      ['a', 10],
      ['b', 20],
    ]),
  );
  assert.deepEqual(restore(backup, log, 3), new Map([['b', 20]]));
});

test('a backup that ended after the mistake cannot go back before it', () => {
  const backup = { documents: new Map<string, number>(), started: 3, ended: 5 };
  assert.throws(() => restore(backup, [], 4), /take an older one/);
});

test('a copy that took some time becomes correct with the oplog', () => {
  const change = fc.record({
    key: fc.constantFrom('a', 'b', 'c'),
    value: fc.option(fc.nat(9), { nil: undefined }),
  });
  const moments = fc.tuple(fc.nat(12), fc.nat(12), fc.nat(12), fc.nat(12), fc.nat(12));
  fc.assert(
    fc.property(fc.array(change, { maxLength: 12 }), moments, (changes, unsorted) => {
      const log: Entry[] = changes.map((each, index) => ({ ...each, time: index + 1 }));
      const stateAt = (time: number): Documents => restore(EMPTY, log, time);
      const [started, a, b, c, until] = unsorted.toSorted((x, y) => x - y);
      // Each key is read at another moment, as in a real copy of a server in use.
      const reads = [
        ['a', a],
        ['b', b],
        ['c', c],
      ] as const;
      const documents = new Map(
        reads.flatMap(([key, time]) => [...stateAt(time!)].filter(([other]) => other === key)),
      );
      const restored = restore({ documents, started: started!, ended: c! }, log, until!);
      assert.deepEqual(new Map([...restored].toSorted()), new Map([...stateAt(until!)].toSorted()));
    }),
  );
});
