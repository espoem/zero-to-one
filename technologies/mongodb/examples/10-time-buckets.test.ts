import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { type Measurement, pack } from './lib/10-time-buckets.ts';

const HOUR = 3600;

/** One value each second, from the sources in turn. */
function values(count: number, sources: number, type = (_n: number) => 'double'): Measurement[] {
  return Array.from({ length: count }, (_, n) => ({
    meta: `sensor${n % sources}`,
    time: n,
    types: { value: type(n) },
  }));
}

test('a bucket holds at most 1000 measurements', () => {
  assert.deepEqual(
    pack(values(2500, 1), HOUR).map(({ count }) => count),
    [1000, 1000, 500],
  );
});

test('a source that is different in each measurement makes one bucket for each', () => {
  assert.equal(pack(values(100, 100), HOUR).length, 100);
});

test('a field that changes between a number and null closes the bucket each time', () => {
  const changing = values(100, 1, (n) => (n % 2 === 0 ? 'double' : 'null'));
  assert.equal(pack(changing, HOUR).length, 100);
  const missing = values(100, 1).map((each) =>
    each.time % 2 === 0 ? each : { ...each, types: {} },
  );
  assert.equal(pack(missing, HOUR).length, 1);
});

test('an old measurement does not fit into the open bucket', () => {
  const [first] = values(1, 1);
  const late = [
    { ...first!, time: 7200 },
    { ...first!, time: 0 },
  ];
  assert.equal(pack(late, HOUR).length, 2);
});

test('every measurement is in one bucket', () => {
  const measurement = fc.record({
    meta: fc.constantFrom('a', 'b', 'c'),
    time: fc.nat({ max: 10_000 }),
    types: fc.constantFrom<Measurement['types']>({ value: 'double' }, { value: 'null' }, {}),
  });
  fc.assert(
    fc.property(fc.array(measurement, { maxLength: 200 }), (measurements) => {
      const total = pack(measurements, HOUR).reduce((sum, { count }) => sum + count, 0);
      assert.equal(total, measurements.length);
    }),
  );
});
