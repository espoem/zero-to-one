import test from 'node:test';
import assert from 'node:assert';
import { PromQLEngine, NativeHistogram } from './lib/observability-model.ts';

test('06 - PromQL rate calculation with counter reset correction and interval guard (Gotcha #7)', () => {
  const samples = [
    { timestamp: 0, value: 100 },
    { timestamp: 10, value: 120 },
  ];
  const r = PromQLEngine.rate(samples, 20, 15);
  assert.strictEqual(r, null);
});

test('06 - PromQL rate with counter reset and valid range', () => {
  const samples = [
    { timestamp: 0, value: 100 },
    { timestamp: 30, value: 150 },
    { timestamp: 60, value: 20 },
    { timestamp: 90, value: 70 },
  ];
  const r = PromQLEngine.rate(samples, 90, 15);
  assert.ok(r !== null);
  assert.ok(Math.abs(r - 120 / 90) < 1e-12);
});

test('06 - Vector matching algebra (on, group_left)', () => {
  const left = [
    { labels: { service: 'payment', version: 'v1' }, value: 10 },
    { labels: { service: 'search', version: 'v1' }, value: 5 },
  ];
  const right = [{ labels: { service: 'payment', tier: 'gold' }, value: 2 }];
  const joined = PromQLEngine.matchBinary(left, right, {
    on: ['service'],
    groupLeft: true,
    groupLeftLabels: ['tier'],
  });
  assert.strictEqual(joined.length, 1);
  assert.strictEqual(joined[0]?.value, 20);
  assert.strictEqual(joined[0]?.labels['tier'], 'gold');
  assert.strictEqual(joined[0]?.labels['service'], 'payment');
});

test('06 - Histogram quantile aggregation ordering (Gotcha #9)', () => {
  const aggregated = NativeHistogram.aggregateRates([
    [
      { le: 0.1, rate: 0.05 },
      { le: 0.5, rate: 0.4 },
    ],
    [
      { le: 0.1, rate: 0.05 },
      { le: 0.5, rate: 0.4 },
    ],
  ]);
  assert.deepStrictEqual(aggregated, [
    { le: 0.1, rate: 0.1 },
    { le: 0.5, rate: 0.8 },
  ]);
  const buckets = aggregated.map((bucket) => ({ upperBound: bucket.le, count: bucket.rate }));
  assert.strictEqual(NativeHistogram.evaluate(buckets, 0.99), 0.5);
});
