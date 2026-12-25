import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { publish, resume, startFeed } from './lib/12-event-feed.ts';

test('a client that was away too long must reload', () => {
  let feed = startFeed<string>(1);
  for (const data of ['a', 'b', 'c']) feed = publish(feed, data, 2);
  assert.deepEqual(resume(feed, 1, 1), [
    { id: 2, data: 'b' },
    { id: 3, data: 'c' },
  ]);
  assert.equal(resume(feed, 1, 0), 'reload');
});

test('after a restart of the server, old IDs mean nothing', () => {
  let feed = startFeed<string>(2);
  for (const data of ['x', 'y', 'z']) feed = publish(feed, data, 10);
  assert.equal(resume(feed, 1, 2), 'reload'); // it saw 2 events of run 1, not x and y
});

test('a client never has a gap without knowing it', () => {
  const sizes = { n: fc.integer({ min: 0, max: 30 }), keep: fc.integer({ min: 1, max: 10 }) };
  fc.assert(
    fc.property(fc.record({ ...sizes, seen: fc.nat({ max: 30 }) }), ({ n, keep, seen }) => {
      fc.pre(seen <= n);
      let feed = startFeed<number>(1);
      for (let i = 1; i <= n; i += 1) feed = publish(feed, i, keep);
      const missed = resume(feed, 1, seen);
      const expected = Array.from({ length: n - seen }, (_, i) => seen + i + 1);
      if (missed === 'reload') assert.ok(n - seen > keep);
      else
        assert.deepEqual(
          missed.map((event) => event.data),
          expected,
        );
    }),
  );
});
