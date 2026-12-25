import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { claim, finish, type Job, newJob, postpone } from './lib/10-job-lease.ts';

test('only the newest worker finishes a job, and no lease is broken', () => {
  const step = fc.record({
    pause: fc.nat({ max: 4 }),
    kind: fc.constantFrom('claim', 'finish', 'postpone'),
    worker: fc.nat({ max: 5 }),
  });
  fc.assert(
    fc.property(fc.array(step, { maxLength: 30 }), (steps) => {
      let job: Job = newJob(0);
      let [now, busyUntil] = [0, 0];
      for (const { pause, kind, worker } of steps) {
        now += pause;
        const before = job;
        if (kind === 'claim') {
          const next = claim(job, now, 3, 4);
          if (next) assert.ok(now >= busyUntil);
          job = next ?? job;
        } else {
          const next = kind === 'finish' ? finish(job, worker) : postpone(job, worker, now + 3);
          assert.equal(next !== undefined, job.state === 'open' && worker === job.attempt);
          job = next ?? job;
        }
        busyUntil = job.freeAt;
        assert.ok(job.attempt <= 4);
        if (before.state !== 'open') assert.deepEqual(job, before);
      }
    }),
  );
});

test('a job whose workers all disappear fails after the last attempt', () => {
  let job = newJob(0);
  for (const now of [0, 10, 20]) job = claim(job, now, 10, 3) ?? job;
  assert.deepEqual(job, { state: 'open', attempt: 3, freeAt: 30 });
  assert.equal(claim(job, 29, 10, 3), undefined);
  assert.equal(claim(job, 30, 10, 3)?.state, 'failed');
});
