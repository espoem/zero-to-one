import test from 'node:test';
import assert from 'node:assert';
import { W3CTraceContextParser, SpanBuilder, spanDuration } from './lib/observability-model.ts';

test('02 - OTel model and W3C propagation edge cases', () => {
  const tp = W3CTraceContextParser.parseTraceParent(
    '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01',
  );
  const serialized = W3CTraceContextParser.serializeTraceParent(tp);
  assert.strictEqual(serialized, '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01');
});

test('02 - Reject all-zero traceId', () => {
  assert.throws(() => {
    W3CTraceContextParser.parseTraceParent(
      '00-00000000000000000000000000000000-00f067aa0ba902b7-01',
    );
  });
  assert.throws(() => {
    W3CTraceContextParser.parseTraceParent(
      '00-4bf92f3577b34da6a3ce929d0e0e4736-0000000000000000-01',
    );
  });
});

test('02 - Span attribute preservation and status handling', () => {
  const span = new SpanBuilder('GET /api/v1/payment', 'SERVER', 1000)
    .setAttribute('http.status_code', 200)
    .setAttribute('url.full', '/api/v1/payment?id=123')
    .setStatus('OK')
    .end(1050)
    .build('4bf92f3577b34da6a3ce929d0e0e4736', '00f067aa0ba902b7');
  assert.strictEqual(span.status.code, 'OK');
  assert.strictEqual(span.attributes['http.status_code'], 200);
  assert.strictEqual(spanDuration(span), 50);
});

test('02 - Clock skew and span duration verification', () => {
  const span = new SpanBuilder('skew-span', 'CLIENT', 2000)
    .end(1950)
    .build('4bf92f3577b34da6a3ce929d0e0e4736', '00f067aa0ba902b7');
  assert.ok(span.endTime !== undefined);
  assert.ok(spanDuration(span) < 0);
  assert.strictEqual(spanDuration(span), -50);
});
