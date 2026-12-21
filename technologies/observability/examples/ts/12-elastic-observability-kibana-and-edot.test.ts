import test from 'node:test';
import assert from 'node:assert';
import {
  ESQLSimulator,
  EdotMapper,
  ElasticMappingGuard,
  KibanaTaskQueue,
  SpanBuilder,
} from './lib/observability-model.ts';

test('12 - Elastic Observability ES|QL simulation and stats grouping', () => {
  const events = [
    { service: 'payment', status: 200 },
    { service: 'payment', status: 500 },
    { service: 'checkout', status: 200 },
  ];
  const result = ESQLSimulator.execute(events, 'FROM logs | STATS count() BY service');
  assert.strictEqual(result.length, 2);
  const paymentStat = result.find((r) => r['service'] === 'payment');
  assert.strictEqual(paymentStat?.['count'], 2);
});

test('12 - EDOT (Elastic Distribution of OpenTelemetry) telemetry pipeline', () => {
  const span = new SpanBuilder('GET /checkout', 'SERVER', 100)
    .setAttribute('service.name', 'checkout-api')
    .setStatus('OK')
    .build('4bf92f3577b34da6a3ce929d0e0e4736', '00f067aa0ba902b7');
  const document = EdotMapper.toDocument(span);
  assert.strictEqual(document['trace.id'], '4bf92f3577b34da6a3ce929d0e0e4736');
  assert.strictEqual(document['service.name'], 'checkout-api');
  assert.strictEqual(document['status'], 'OK');
});

test('12 - Elasticsearch dynamic mapping field explosion limit rejection', () => {
  assert.strictEqual(ElasticMappingGuard.validateFieldCount(1000, 1000), true);
  assert.throws(() => ElasticMappingGuard.validateFieldCount(1200, 1000), /Mapping limit exceeded/);
});

test('12 - Kibana task manager queue saturation check', () => {
  assert.strictEqual(KibanaTaskQueue.isSaturated(50000), true);
  assert.strictEqual(KibanaTaskQueue.isSaturated(5000), false);
});
