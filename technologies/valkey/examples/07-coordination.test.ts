import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { FencedLock, FencedResource } from './lib/07-fenced-lock.ts';
import { FixedWindow, Gcra } from './lib/07-rate-limits.ts';
import { once } from './lib/07-once.ts';

test('a holder that was asleep cannot overwrite its successor', () => {
  const lock = new FencedLock();
  const file = new FencedResource<string>();
  const first = lock.acquire(0, 10);
  assert.equal(lock.acquire(5, 10), undefined, 'the lock is taken');
  // The first holder sleeps until 20. Its lock has expired at 10.
  const second = lock.acquire(12, 10);
  assert.deepEqual([first, second], [1, 2]);
  assert.equal(file.write(second ?? 0, 'new'), true);
  assert.equal(file.write(first ?? 0, 'old'), false);
  assert.equal(file.value, 'new');
});

test('a late release does not free the lock of somebody else', () => {
  const lock = new FencedLock();
  lock.acquire(0, 10);
  lock.acquire(12, 10);
  assert.equal(lock.release(1, 13), false);
  assert.equal(lock.acquire(14, 10), undefined, 'the second holder still has it');
  assert.equal(lock.release(2, 15), true);
  assert.equal(lock.acquire(15, 10), 3);
});

test('a fixed window lets twice the limit through at its border', () => {
  const limiter = new FixedWindow(10, 60);
  const allowed = (now: number, requests: number) =>
    Array.from({ length: requests }, () => limiter.request(now)).filter((d) => d.allowed).length;
  assert.equal(allowed(0, 1), 1);
  assert.equal(allowed(59, 20), 9);
  assert.equal(allowed(60, 20), 10, '19 requests within one second');
  assert.deepEqual(limiter.request(61), { allowed: false, retryAfter: 59 });
});

test('GCRA allows a burst and then one request per interval', () => {
  const limiter = new Gcra(10, 3);
  const at = (now: number) => limiter.request(now);
  assert.deepEqual(
    [at(0), at(0), at(0)].map((d) => d.allowed),
    [true, true, true],
  );
  assert.deepEqual(at(0), { allowed: false, retryAfter: 10 });
  assert.deepEqual(at(9), { allowed: false, retryAfter: 1 });
  assert.equal(at(10).allowed, true);
  assert.equal(at(1000).allowed && at(1000).allowed && at(1000).allowed, true, 'full again');
  assert.equal(at(1000).allowed, false);
});

test('GCRA never allows more than the burst plus one request per interval', () => {
  fc.assert(
    fc.property(
      fc.array(fc.nat(15), { maxLength: 80 }),
      fc.integer({ min: 1, max: 10 }),
      fc.integer({ min: 1, max: 5 }),
      (pauses, interval, burst) => {
        const limiter = new Gcra(interval, burst);
        const accepted: number[] = [];
        let now = 0;
        for (const pause of pauses) {
          now += pause;
          const decision = limiter.request(now);
          if (decision.allowed) accepted.push(now);
          else assert.ok(decision.retryAfter > 0);
        }
        accepted.forEach((start, i) => {
          accepted.slice(i).forEach((end, more) => {
            assert.ok(more + 1 <= burst + Math.floor((end - start) / interval));
          });
        });
      },
    ),
  );
});

test('a refused caller that waits as told is allowed', () => {
  fc.assert(
    fc.property(fc.array(fc.nat(5), { maxLength: 40 }), (pauses) => {
      const limiter = new Gcra(7, 2);
      let now = 0;
      for (const pause of pauses) {
        now += pause;
        const decision = limiter.request(now);
        if (decision.allowed) continue;
        now += decision.retryAfter;
        assert.equal(limiter.request(now).allowed, true);
      }
    }),
  );
});

test('a lost write of the answer does not free the claim', async () => {
  const sent: string[] = [];
  const client = {
    customCommand: async (words: string[]) => {
      sent.push(words.join(' '));
      if (words.includes('IFEQ')) throw new Error('timeout');
      return null;
    },
  };
  await assert.rejects(
    once(client, 'idem:k', { fingerprint: 'f' }, async () => 'paid'),
    /timeout/,
  );
  assert.equal(sent.length, 2, sent.join('\n'));
  assert.ok(!sent.some((command) => command.startsWith('DELIFEQ')));
});
