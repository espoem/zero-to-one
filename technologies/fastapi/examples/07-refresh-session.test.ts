import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { newSession, refresh } from './lib/07-refresh-session.ts';

const GRACE = 2;

test('no token works at two moments that are further apart than the grace time', () => {
  const steps = fc.array(fc.record({ back: fc.nat({ max: 3 }), wait: fc.nat({ max: 4 }) }));
  fc.assert(
    fc.property(steps, (list) => {
      let session = newSession(0);
      let now = 0;
      const firstUse = new Map<number, number>();
      for (const { back, wait } of list) {
        now += wait;
        const used = Math.max(1, session.newest - back);
        const wasRevoked = session.revoked;
        const result = refresh(session, used, now, GRACE);
        session = result.session;
        if (result.next === 'refused') {
          assert.ok(session.revoked);
          continue;
        }
        assert.ok(!wasRevoked);
        if (!firstUse.has(used)) firstUse.set(used, now);
        assert.ok(now - firstUse.get(used)! <= GRACE);
      }
    }),
  );
});

test('an answer that got lost can be repeated, but a stolen old token ends the session', () => {
  const { session } = refresh(newSession(0), 1, 10, GRACE);
  assert.equal(refresh(session, 1, 11, GRACE).next, 2);
  const theft = refresh(session, 1, 20, GRACE);
  assert.equal(theft.next, 'refused');
  assert.equal(refresh(theft.session, 2, 21, GRACE).next, 'refused');
});
