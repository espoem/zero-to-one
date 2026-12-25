import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { after, newFeed, publish } from './lib/09-event-feed.ts';

test('a client that comes back gets every missed event once, or has to reload', () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 1, max: 5 }),
      fc.integer({ min: 0, max: 12 }),
      fc.integer({ min: 0, max: 15 }),
      (size, published, seen) => {
        let feed = newFeed<string>(size);
        for (let id = 1; id <= published; id += 1) feed = publish(feed, `event ${id}`);
        const missed = Array.from({ length: Math.max(0, published - seen) }, (_, i) => ({
          id: seen + i + 1,
          data: `event ${seen + i + 1}`,
        }));
        const possible = seen <= published && missed.length <= size;
        assert.deepEqual(after(feed, seen), possible ? missed : 'reload');
      },
    ),
  );
});
