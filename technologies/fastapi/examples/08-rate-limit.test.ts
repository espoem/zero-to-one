import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { take } from './lib/08-rate-limit.ts';

const rates = fc.record({
  interval: fc.integer({ min: 1, max: 5 }),
  burst: fc.integer({ min: 1, max: 4 }),
});

test('no window contains more than the burst and one request per interval', () => {
  fc.assert(
    fc.property(rates, fc.array(fc.nat({ max: 6 }), { maxLength: 40 }), (rate, pauses) => {
      const allowed: number[] = [];
      let [free, now] = [0, 0];
      for (const pause of pauses) {
        now += pause;
        const result = take(free, now, rate);
        free = result.free;
        if (result.wait === 0) allowed.push(now);
        else assert.equal(take(free, now + result.wait, rate).wait, 0); // the promise is true
      }
      for (const [i, from] of allowed.entries())
        for (const [j, to] of allowed.entries())
          if (j >= i) assert.ok(j - i + 1 <= rate.burst + Math.floor((to - from) / rate.interval));
    }),
  );
});

test('a quiet time gives back the burst and nothing more', () => {
  const rate = { interval: 10, burst: 3 };
  let free = 0;
  const waits = [1000, 1000, 1000, 1000, 1010].map((now) => {
    const result = take(free, now, rate);
    free = result.free;
    return result.wait;
  });
  assert.deepEqual(waits, [0, 0, 0, 10, 0]);
});
