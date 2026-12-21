import test from 'node:test';
import assert from 'node:assert';
import { LokiIngesterSimulator, LokiLogQL } from './lib/observability-model.ts';

test('09 - Loki log stream ingestion with structured metadata (Gotcha #13)', () => {
  const ingester = new LokiIngesterSimulator();
  ingester.ingest({ app: 'payment', env: 'prod' }, 'INFO request success');
  assert.strictEqual(ingester.getStreamCount(), 1);
  assert.strictEqual(ingester.getLineCount({ app: 'payment', env: 'prod' }), 1);
});

test('09 - High cardinality stream label rejection (Gotcha #13)', () => {
  const ingester = new LokiIngesterSimulator();
  assert.throws(() => {
    ingester.ingest({ app: 'payment', user_id: 'user_12345' }, 'ERROR unauthorized');
  });
});

test('09 - LogQL line filter evaluation handles comparison operators and rejects unsupported syntax', () => {
  const line = 'level=ERROR msg="database connection timeout"';
  assert.strictEqual(LokiLogQL.evaluateLineFilter(line, '|= "ERROR"'), true);
  assert.strictEqual(LokiLogQL.evaluateLineFilter(line, '!= "DEBUG"'), true);
  assert.strictEqual(LokiLogQL.evaluateLineFilter(line, '|= "DEBUG"'), false);
  assert.throws(() => LokiLogQL.evaluateLineFilter(line, 'ERROR'));
});

test('09 - Structured metadata values do not create new streams', () => {
  const ingester = new LokiIngesterSimulator();
  ingester.ingestWithMetadata({ app: 'payment', env: 'prod' }, { user_id: 'user-1' }, 'line one');
  ingester.ingestWithMetadata({ app: 'payment', env: 'prod' }, { user_id: 'user-2' }, 'line two');
  assert.strictEqual(ingester.getStreamCount(), 1);
  assert.strictEqual(ingester.getLineCount({ app: 'payment', env: 'prod' }), 2);
});
