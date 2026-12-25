import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { lagInTime, type LagSample, lagState } from './lib/12-lag.ts';
import { quotaFor, type QuotaRule } from './lib/12-quota-lookup.ts';
import { QuotaMeter } from './lib/12-quota-meter.ts';
import { RollingRestart } from './lib/12-rolling-restart.ts';

test('a short burst is free, a lasting rate above the quota is delayed', () => {
  const meter = new QuotaMeter(1000);
  assert.equal(meter.record(10_000, 0), 0);
  assert.equal(meter.record(1000, 0), 1000, 'now 11,000 bytes stand in a window of 10 seconds');
});

test('a client with small requests that waits as told keeps to its quota after the free start', () => {
  const sizes = fc.array(fc.integer({ min: 1, max: 1000 }), { minLength: 1, maxLength: 200 });
  fc.assert(
    fc.property(sizes, (requests) => {
      const meter = new QuotaMeter(1000);
      let now = 0;
      let sent = 0;
      for (const bytes of requests) {
        now += meter.record(bytes, now);
        sent += bytes;
        // The free start is ten seconds. Rounding costs at most half a millisecond per request.
        assert.ok(sent <= 10_000 + now + requests.length);
      }
    }),
  );
});

test('with large requests a client stays above its quota although it waits', () => {
  const meter = new QuotaMeter(1000);
  let now = 0;
  for (let pair = 0; pair < 100; pair += 1) {
    now += meter.record(30_000, now);
    now += meter.record(10_000, now);
  }
  const average = (100 * 40_000) / (now / 1000);
  assert.ok(average > 1300, `${average} bytes per second with a quota of 1000`);
});

test('the most exact quota wins, and a user beats a client ID', () => {
  const rules: QuotaRule[] = [
    { clientId: 'report', bytesPerSecond: 1 },
    { user: null, bytesPerSecond: 2 },
    { user: 'anna', bytesPerSecond: 3 },
    { user: 'anna', clientId: null, bytesPerSecond: 4 },
  ];
  assert.equal(quotaFor(rules, 'anna', 'report')?.bytesPerSecond, 4);
  assert.equal(quotaFor(rules, 'boris', 'report')?.bytesPerSecond, 2);
  assert.equal(quotaFor(rules.slice(0, 1), 'boris', 'report')?.bytesPerSecond, 1);
  assert.equal(quotaFor([], 'boris', 'report'), undefined, 'no rule means no limit');
});

test('each of the eight levels wins over all levels below it', () => {
  const levels: Omit<QuotaRule, 'bytesPerSecond'>[] = [
    { user: 'anna', clientId: 'report' },
    { user: 'anna', clientId: null },
    { user: 'anna' },
    { user: null, clientId: 'report' },
    { user: null, clientId: null },
    { user: null },
    { clientId: 'report' },
    { clientId: null },
  ];
  const rules = levels.map((level, bytesPerSecond): QuotaRule => ({ ...level, bytesPerSecond }));
  for (let first = 0; first < rules.length; first += 1) {
    const remaining = rules.slice(first).toReversed();
    assert.equal(quotaFor(remaining, 'anna', 'report')?.bytesPerSecond, first);
  }
});

const samples = (...points: [committed: number, end: number][]): LagSample[] =>
  points.map(([committed, end], index) => ({ at: index * 10, committed, end }));

test('a small lag that does not move is worse than a large one that shrinks', () => {
  assert.equal(lagState(samples([5, 6], [5, 7], [5, 8])), 'stuck');
  assert.equal(lagState(samples([0, 90_000], [30_000, 91_000], [60_000, 92_000])), 'ok');
  assert.equal(lagState(samples([0, 10], [5, 20], [10, 40])), 'behind');
});

test('one sample cannot show that a group is stuck', () => {
  assert.equal(lagState(samples([5, 100])), 'ok');
});

test('a group without new records is not stuck', () => {
  assert.equal(lagState(samples([8, 8], [8, 8], [8, 8])), 'ok');
});

test('lag in time comes from the moment when the log ended at the committed offset', () => {
  const seen = samples([0, 0], [0, 100], [50, 200]);
  assert.equal(lagInTime(seen), 15, 'offset 50 was the end after 5 of the 20 milliseconds');
  assert.equal(lagInTime(samples([7, 7])), 0);
  assert.equal(lagInTime(samples([3, 9], [4, 12])), undefined, 'the samples start too late');
});

test('the next broker stops only after the last one has caught up', () => {
  const restart = new RollingRestart([{ replicas: [1, 2, 3], minInSync: 2 }]);
  assert.equal(restart.stop(1), true);
  assert.equal(restart.next(), undefined);
  restart.start(1);
  assert.equal(restart.next(), undefined, 'the broker runs, but its copy is old');
  restart.caughtUp(1);
  assert.equal(restart.next(), 2);
});

test('a second broker waits even if the minimum would allow it', () => {
  const restart = new RollingRestart([{ replicas: [1, 2, 3], minInSync: 1 }]);
  restart.stop(1);
  assert.equal(restart.next(), undefined);
});

test('a partition without a spare replica blocks the restart', () => {
  const restart = new RollingRestart([
    { replicas: [1, 2, 3], minInSync: 2 },
    { replicas: [2, 3], minInSync: 2 },
  ]);
  assert.equal(restart.stop(2), false);
  assert.equal(restart.next(), 1, 'only broker 1 holds no such partition');
});

test('a restart never leaves a partition below its minimum and always finishes', () => {
  const partition = fc
    .uniqueArray(fc.integer({ min: 1, max: 6 }), { minLength: 2, maxLength: 4 })
    .chain((replicas) =>
      fc.record({
        replicas: fc.constant(replicas),
        minInSync: fc.integer({ min: 1, max: replicas.length - 1 }),
      }),
    );
  fc.assert(
    fc.property(fc.array(partition, { minLength: 1, maxLength: 8 }), (partitions) => {
      const restart = new RollingRestart(partitions);
      while (!restart.finished) {
        const stopped: number[] = [];
        for (let id = restart.next(); id !== undefined; id = restart.next()) {
          assert.ok(restart.stop(id));
          stopped.push(id);
          for (const plan of partitions) assert.ok(restart.inSync(plan) >= plan.minInSync);
        }
        assert.ok(stopped.length > 0, 'some broker can always stop');
        for (const id of stopped) {
          restart.start(id);
          restart.caughtUp(id);
        }
      }
    }),
  );
});
