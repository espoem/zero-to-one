import test from 'node:test';
import assert from 'node:assert';
import { AsyncLocalStorage } from 'node:async_hooks';
import { correlateLogRecord, SpanBuilder, spanDuration } from './lib/observability-model.ts';

test('03 - AsyncLocalStorage context propagation across promises', async () => {
  const als = new AsyncLocalStorage<{ traceId: string }>();
  await als.run({ traceId: '4bf92f3577b34da6a3ce929d0e0e4736' }, async () => {
    const store = als.getStore();
    assert.strictEqual(store?.traceId, '4bf92f3577b34da6a3ce929d0e0e4736');
    await Promise.resolve();
    const storeAfter = als.getStore();
    assert.strictEqual(storeAfter?.traceId, '4bf92f3577b34da6a3ce929d0e0e4736');
  });
});

test('03 - Log formatter correlation with trace ID', () => {
  const correlated = correlateLogRecord(
    { message: 'test error' },
    { traceId: '4bf92f3577b34da6a3ce929d0e0e4736' },
  );
  const log = JSON.parse(JSON.stringify(correlated));
  assert.strictEqual(log.fields.trace_id, '4bf92f3577b34da6a3ce929d0e0e4736');
  assert.strictEqual(log.message, 'test error');
});

test('03 - Unended span keeps undefined endTime and zero duration', () => {
  const span = new SpanBuilder('unfinished', 'SERVER', 2000)
    .setAttribute('error', true)
    .build('4bf92f3577b34da6a3ce929d0e0e4736', '00f067aa0ba902b7');
  assert.strictEqual(span.endTime, undefined);
  assert.strictEqual(spanDuration(span), 0);
});

test('03 - Manual span creation and attribute setting', () => {
  const span = new SpanBuilder('manual-span', 'INTERNAL', 100)
    .setAttribute('user.id', 'user_999')
    .setStatus('ERROR', 'boom')
    .build('4bf92f3577b34da6a3ce929d0e0e4736', '00f067aa0ba902b7');
  assert.strictEqual(span.attributes['user.id'], 'user_999');
  assert.strictEqual(span.status.code, 'ERROR');
  assert.strictEqual(span.status.message, 'boom');
});

test('03 - Log correlation injects trace_id and span_id into structured fields', () => {
  const correlated = correlateLogRecord(
    { message: 'checkout failed', fields: { service: 'payment' } },
    { traceId: '4bf92f3577b34da6a3ce929d0e0e4736', spanId: '00f067aa0ba902b7' },
  );
  assert.strictEqual(correlated.fields['service'], 'payment');
  assert.strictEqual(correlated.fields['trace_id'], '4bf92f3577b34da6a3ce929d0e0e4736');
  assert.strictEqual(correlated.fields['span_id'], '00f067aa0ba902b7');
});
