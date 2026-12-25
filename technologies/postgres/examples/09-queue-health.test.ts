import assert from 'node:assert/strict';
import test from 'node:test';
import fc from 'fast-check';
import { deadRowEstimate, horizonProfile, type SnapshotSpan } from './lib/09-queue-health.ts';

const spans = fc.array(
  fc
    .record({ start: fc.integer({ min: 0, max: 40 }), length: fc.integer({ min: 1, max: 15 }) })
    .map(({ start, length }) => ({ start, end: start + length })),
  { maxLength: 8 },
);

/** Naive oracle: inspect every unit interval. */
function profileByScanning(input: readonly SnapshotSpan[]) {
  let maxLag = 0;
  let longestPinned = 0;
  let pinned = 0;
  for (let t = 0; t < 60; t += 1) {
    const live = input.filter((s) => s.start <= t && t < s.end);
    pinned = live.length > 0 ? pinned + 1 : 0;
    longestPinned = Math.max(longestPinned, pinned);
    if (live.length > 0) maxLag = Math.max(maxLag, t + 1 - Math.min(...live.map((s) => s.start)));
  }
  return { maxLag, longestPinned };
}

test('horizonProfile agrees with a unit-by-unit scan', () => {
  fc.assert(
    fc.property(spans, (input) => {
      assert.deepEqual(horizonProfile(input), profileByScanning(input));
    }),
  );
});

test('staggered 40-second queries pin the horizon continuously but its lag stays at 40 seconds', () => {
  const reports = Array.from({ length: 30 }, (_, i) => ({ start: i * 20, end: i * 20 + 40 }));
  assert.deepEqual(horizonProfile(reports), { maxLag: 40, longestPinned: 620 });
  assert.deepEqual(horizonProfile([{ start: 0, end: 620 }]), { maxLag: 620, longestPinned: 620 });
});

test('horizonProfile rejects an empty span', () => {
  assert.throws(() => horizonProfile([{ start: 5, end: 5 }]), RangeError);
});

test('deadRowEstimate grows with horizon lag even when vacuum runs every minute', () => {
  assert.equal(deadRowEstimate(800, 0, 60), 48_000);
  assert.equal(deadRowEstimate(800, 120, 60), 144_000);
});
