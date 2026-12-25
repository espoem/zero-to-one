import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { Stream } from './lib/06-stream.ts';

function streamWith(count: number, ...groups: string[]): Stream {
  const stream = new Stream();
  for (const group of groups) stream.createGroup(group);
  for (let i = 1; i <= count; i += 1) stream.add(`job-${i}`);
  return stream;
}

test('consumers of one group share the entries, and each group gets all of them', () => {
  const stream = streamWith(3, 'mail', 'stats');
  const ids = (group: string, consumer: string, count: number) =>
    stream.readNew(group, consumer, 0, count).map((entry) => entry.id);
  assert.deepEqual(ids('mail', 'a', 2), [1, 2]);
  assert.deepEqual(ids('mail', 'b', 2), [3]);
  assert.deepEqual(ids('stats', 'c', 9), [1, 2, 3]);
});

test('an entry of a dead consumer goes to another one after the idle time', () => {
  const stream = streamWith(1, 'mail');
  stream.readNew('mail', 'a', 0, 1);
  assert.deepEqual(stream.claim('mail', 'b', 999, 1000, 1), []);
  assert.deepEqual(stream.claim('mail', 'b', 1000, 1000, 1), [
    { id: 1, value: 'job-1', attempt: 2 },
  ]);
});

test('a slow consumer and its successor both handle the entry', () => {
  const stream = streamWith(1, 'mail');
  const handled = stream.readNew('mail', 'slow', 0, 1);
  handled.push(...stream.claim('mail', 'fast', 60, 60, 1));
  assert.equal(handled.length, 2);
  assert.equal(stream.acknowledge('mail', 1), true);
  assert.equal(stream.acknowledge('mail', 1), false, 'the second confirmation has no effect');
});

test('an entry is deleted when the last group has confirmed it', () => {
  const stream = streamWith(1, 'mail', 'stats');
  stream.readNew('mail', 'a', 0, 1);
  assert.equal(stream.acknowledgeAndDelete('mail', 1), false, 'stats has not read it');
  stream.readNew('stats', 'b', 0, 1);
  assert.equal(stream.acknowledgeAndDelete('stats', 1), true);
  assert.equal(stream.has(1), false);
});

test('trimming removes entries that somebody still has to handle', () => {
  const stream = streamWith(3, 'mail');
  stream.readNew('mail', 'a', 0, 1);
  stream.trim(1);
  assert.deepEqual(stream.claim('mail', 'b', 10, 0, 9), [], 'entry 1 is lost');
  assert.deepEqual(
    stream.readNew('mail', 'b', 10, 9).map((entry) => entry.id),
    [3],
    'entry 2 was never delivered',
  );
});

test('without trimming no entry is lost, whatever consumers do', () => {
  const step = fc.record({
    kind: fc.constantFrom('read', 'claim', 'finish', 'crash'),
    consumer: fc.constantFrom('a', 'b'),
  });
  fc.assert(
    fc.property(fc.array(step, { maxLength: 60 }), (steps) => {
      const stream = streamWith(5, 'mail');
      const held: Record<string, number[]> = { a: [], b: [] };
      const handled = new Set<number>();
      steps.forEach(({ kind, consumer }, now) => {
        const mine = held[consumer] ?? [];
        if (kind === 'read')
          mine.push(...stream.readNew('mail', consumer, now, 2).map((e) => e.id));
        if (kind === 'claim')
          mine.push(...stream.claim('mail', consumer, now, 5, 2).map((e) => e.id));
        if (kind === 'crash') held[consumer] = [];
        if (kind === 'finish') {
          const id = mine.shift();
          if (id === undefined) return;
          handled.add(id);
          stream.acknowledgeAndDelete('mail', id);
        }
        for (let id = 1; id <= 5; id += 1) {
          assert.ok(handled.has(id) || (stream.has(id) && stream.isNeededBy('mail', id)));
        }
      });
    }),
  );
});
