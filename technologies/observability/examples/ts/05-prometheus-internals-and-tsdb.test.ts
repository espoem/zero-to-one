import test from 'node:test';
import assert from 'node:assert';
import {
  TSDBCompactor,
  NativeHistogram,
  TSDBHead,
  applyRelabelRules,
} from './lib/observability-model.ts';

test('05 - TSDB block compaction aggregates adjacent blocks', () => {
  const blocks = [
    { minTime: 0, maxTime: 1000, samples: 50 },
    { minTime: 1001, maxTime: 2000, samples: 60 },
  ];
  const compacted = TSDBCompactor.compactBlocks(blocks);
  assert.strictEqual(compacted.minTime, 0);
  assert.strictEqual(compacted.maxTime, 2000);
  assert.strictEqual(compacted.samples, 110);
});

test('05 - NativeHistogram quantile selects first cumulative bucket covering target', () => {
  const buckets = [
    { upperBound: 0.1, count: 10 },
    { upperBound: 0.5, count: 80 },
    { upperBound: 1.0, count: 10 },
  ];
  assert.strictEqual(NativeHistogram.evaluate(buckets, 0.99), 1.0);
  assert.strictEqual(NativeHistogram.evaluate(buckets, 0.5), 0.5);
});

test('05 - Prometheus relabeling keep/drop and replace rules', () => {
  const labels = { instance: 'localhost:9100', namespace: 'prod' };
  assert.deepStrictEqual(
    applyRelabelRules(labels, [{ action: 'keep', sourceLabel: 'namespace', regex: /^prod$/ }]),
    labels,
  );
  assert.strictEqual(
    applyRelabelRules(labels, [{ action: 'drop', sourceLabel: 'namespace', regex: /^prod$/ }]),
    null,
  );
  const rewritten = applyRelabelRules(labels, [
    {
      action: 'replace',
      sourceLabel: 'instance',
      regex: /^(.*):9100$/,
      replacement: '$1',
      targetLabel: 'host',
    },
  ]);
  assert.strictEqual(rewritten?.['host'], 'localhost');
});

test('05 - TSDB out-of-order sample rejection check', () => {
  const head = new TSDBHead();
  head.append(1000, 1);
  assert.throws(() => head.append(900, 2), /Out-of-order sample rejected/);
  head.append(1001, 3);
  assert.strictEqual(head.getLatestTimestamp(), 1001);
});
