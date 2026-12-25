import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { allow, closedBreaker, record, type Breaker } from './lib/10-circuit-breaker.ts';

const rules = { maxFailures: 3, pause: 10 };

test('it opens after the last allowed failure and lets one probe through after the pause', () => {
  let breaker = closedBreaker;
  for (const now of [1, 2, 3]) breaker = record(breaker, breaker.epoch, false, now, rules);
  assert.equal(allow(breaker, 12).allowed, false);
  const probe = allow(breaker, 13);
  assert.equal(probe.allowed, true);
  assert.equal(allow(probe.breaker, 13).allowed, false);
  const closed = record(probe.breaker, probe.breaker.epoch, true, 14, rules);
  assert.equal(allow(closed, 14).allowed, true);
});

test('a late answer from before the failure does not close the breaker', () => {
  let breaker = closedBreaker;
  const slowCall = breaker.epoch;
  for (const now of [1, 2, 3]) breaker = record(breaker, breaker.epoch, false, now, rules);
  assert.equal(record(breaker, slowCall, true, 4, rules).mode, 'open');
});

test('with a dead service, there is at most one call per pause after the breaker has opened', () => {
  fc.assert(
    fc.property(fc.array(fc.integer({ min: 0, max: 4 }), { maxLength: 200 }), (steps) => {
      let breaker: Breaker = closedBreaker;
      let now = 0;
      let calls = 0;
      for (const step of steps) {
        now += step;
        const next = allow(breaker, now);
        if (!next.allowed) continue;
        calls += 1;
        breaker = record(next.breaker, next.breaker.epoch, false, now, rules);
      }
      assert.ok(calls <= rules.maxFailures + Math.floor(now / rules.pause));
    }),
  );
});
