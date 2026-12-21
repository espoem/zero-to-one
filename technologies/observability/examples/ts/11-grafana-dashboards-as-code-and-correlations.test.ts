import test from 'node:test';
import assert from 'node:assert';
import { validateDashboardSchema, ExemplarLink } from './lib/observability-model.ts';

test('11 - Grafana 13 dynamic dashboards schema validation', () => {
  const dashboard = {
    title: 'Production Overview',
    panels: [{ id: 1, type: 'timeseries', title: 'CPU Usage' }],
  };
  assert.strictEqual(validateDashboardSchema(dashboard), true);
});

test('11 - Reject invalid dashboard schema without title', () => {
  assert.strictEqual(validateDashboardSchema({ panels: [] }), false);
  assert.strictEqual(validateDashboardSchema({ title: 'Missing panels', panels: {} }), false);
});

test('11 - Exemplar correlation between traces and metrics', () => {
  const traceId = '4bf92f3577b34da6a3ce929d0e0e4736';
  assert.strictEqual(ExemplarLink.extractTraceId({ exemplar: { traceId } }), traceId);
  assert.strictEqual(ExemplarLink.extractTraceId({ exemplar: { traceId: 'not-a-trace' } }), null);
  assert.strictEqual(ExemplarLink.extractTraceId({}), null);
});

test('11 - Dashboard schema rejects empty title and non-array panels', () => {
  assert.strictEqual(validateDashboardSchema({ title: 'Backup', panels: [{ id: 1 }] }), true);
  assert.strictEqual(validateDashboardSchema({ title: '', panels: [] }), false);
});
