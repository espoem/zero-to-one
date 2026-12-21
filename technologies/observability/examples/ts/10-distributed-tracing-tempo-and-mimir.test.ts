import test from 'node:test';
import assert from 'node:assert';
import {
  ConsistentHashRing,
  MimirTenantStore,
  TraceQL,
  deduplicateHaSeries,
} from './lib/observability-model.ts';

test('10 - Mimir consistent hash ring routing (Gotcha #6)', () => {
  const ring = new ConsistentHashRing();
  ring.addNode('mimir-ingester-1');
  ring.addNode('mimir-ingester-2');
  const node = ring.getNode('trace-id-abc123xyz');
  assert.ok(node === 'mimir-ingester-1' || node === 'mimir-ingester-2');
  assert.strictEqual(ring.getNode('trace-id-abc123xyz'), node);
});

test('10 - Mimir multi-tenant series isolation', () => {
  const store = new MimirTenantStore();
  store.ingest('tenant-ecommerce-prod', 'series-a');
  store.ingest('tenant-analytics', 'series-b');
  assert.deepStrictEqual(store.query('tenant-ecommerce-prod'), ['series-a']);
  assert.deepStrictEqual(store.query('tenant-analytics'), ['series-b']);
  assert.deepStrictEqual(store.query('tenant-missing'), []);
});

test('10 - TraceQL attribute filter matching', () => {
  const span = { attributes: { 'http.status_code': 500, error: true } };
  assert.strictEqual(TraceQL.matchesAttribute(span, 'http.status_code', '>=', 500), true);
  assert.strictEqual(TraceQL.matchesAttribute(span, 'http.status_code', '>=', 501), false);
  assert.strictEqual(TraceQL.matchesAttribute(span, 'error', '=', true), true);
});

test('10 - Prometheus HA pair external label deduplication', () => {
  const deduplicated = deduplicateHaSeries([
    { labels: { cluster: 'us-east', replica: 'A' } },
    { labels: { cluster: 'us-east', replica: 'B' } },
    { labels: { cluster: 'eu-west', replica: 'A' } },
  ]);
  assert.strictEqual(deduplicated.length, 2);
  assert.deepStrictEqual(deduplicated[0], { labels: { cluster: 'us-east' } });
});
