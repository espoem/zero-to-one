import test from 'node:test';
import assert from 'node:assert';
import {
  CollectorPipelineSimulator,
  ConsistentHashRing,
  SpanBuilder,
} from './lib/observability-model.ts';

test('04 - Memory limiter backpressure trigger and OOM prevention (Gotcha #5)', () => {
  const spans: any[] = [];
  assert.throws(() => {
    CollectorPipelineSimulator.process(spans, 1000000, 1200000);
  });
  assert.deepStrictEqual(CollectorPipelineSimulator.process(spans, 1000000, 1000000), spans);
});

test('04 - Tail sampling hash routing across collector instances (Gotcha #6)', () => {
  const ring = new ConsistentHashRing();
  ring.addNode('collector-1');
  ring.addNode('collector-2');
  const first = ring.getNode('4bf92f3577b34da6a3ce929d0e0e4736');
  const second = ring.getNode('4bf92f3577b34da6a3ce929d0e0e4736');
  assert.ok(first === 'collector-1' || first === 'collector-2');
  assert.strictEqual(second, first);
  assert.strictEqual(new ConsistentHashRing().getNode('missing'), null);
});

test('04 - OTTL-style attribute filtering drops configured attributes', () => {
  const healthSpan = new SpanBuilder('health_check', 'SERVER', 100)
    .setAttribute('http.route', '/healthz')
    .build('4bf92f3577b34da6a3ce929d0e0e4736', '00f067aa0ba902b7');
  const paymentSpan = new SpanBuilder('charge', 'SERVER', 100)
    .setAttribute('http.route', '/payments')
    .build('4bf92f3577b34da6a3ce929d0e0e4736', '00f067aa0ba902b8');
  const filtered = CollectorPipelineSimulator.dropByAttribute(
    [healthSpan, paymentSpan],
    'http.route',
    '/healthz',
  );
  assert.strictEqual(filtered.length, 1);
  assert.strictEqual(filtered[0]?.attributes['http.route'], '/payments');
});

test('04 - Collector pipeline ordering validation', () => {
  assert.strictEqual(
    CollectorPipelineSimulator.validatePipelineStages([
      'receiver',
      'memory_limiter',
      'processor',
      'exporter',
    ]),
    true,
  );
  assert.strictEqual(
    CollectorPipelineSimulator.validatePipelineStages([
      'receiver',
      'processor',
      'memory_limiter',
      'exporter',
    ]),
    false,
  );
});
