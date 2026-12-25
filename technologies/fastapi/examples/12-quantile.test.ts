import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { histogram, quantile } from './lib/12-quantile.ts';

const BOUNDS = [5, 10, 25, 50, 100];
const times = fc.array(fc.integer({ min: 1, max: 150 }), { minLength: 1, maxLength: 60 });
const bucket = (value: number) => BOUNDS.findIndex((bound) => value <= bound);

test('the estimate is in the same bucket as the exact value', () => {
  fc.assert(
    fc.property(times, fc.integer({ min: 1, max: 100 }), (values, percent) => {
      const sorted = values.toSorted((a, b) => a - b);
      const exact = sorted[Math.ceil((percent * values.length) / 100) - 1] ?? 0;
      const estimate = quantile(BOUNDS, histogram(BOUNDS, values), percent) ?? 0;
      if (exact > 100) assert.equal(estimate, 100);
      else assert.equal(bucket(estimate), bucket(exact));
    }),
  );
});

test('the counts of two processes can be added', () => {
  fc.assert(
    fc.property(times, times, (one, two) => {
      const second = histogram(BOUNDS, two);
      const sum = histogram(BOUNDS, one).map((count, i) => count + (second[i] ?? 0));
      assert.deepEqual(sum, histogram(BOUNDS, [...one, ...two]));
    }),
  );
});

test('the average of two percentiles is wrong', () => {
  const quick = Array.from({ length: 990 }, () => 4);
  const slow = Array.from({ length: 10 }, () => 100);
  const p95 = (values: number[]) => quantile(BOUNDS, histogram(BOUNDS, values), 95) ?? 0;
  assert.ok((p95(quick) + p95(slow)) / 2 > 50);
  assert.ok(p95([...quick, ...slow]) <= 5);
  assert.equal(quantile(BOUNDS, histogram(BOUNDS, []), 95), undefined);
});
