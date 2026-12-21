import test from 'node:test';
import assert from 'node:assert';
import {
  CardinalityGovernanceEngine,
  SamplingPlanner,
  MetaMonitoring,
} from './lib/observability-model.ts';

test('13 - Telemetry cost governance and series limit enforcement', () => {
  const allowed = CardinalityGovernanceEngine.checkSeriesLimit(50000, 100000);
  assert.strictEqual(allowed, true);
});

test('13 - Series limit rejection violation', () => {
  assert.throws(() => {
    CardinalityGovernanceEngine.checkSeriesLimit(150000, 100000);
  });
});

test('13 - Sampling head vs tail cost reduction analysis', () => {
  const traces = Array.from({ length: 20 }, (_, index) => ({
    id: `trace-${index}`,
    isError: index < 3,
  }));
  assert.strictEqual(SamplingPlanner.selectHead(traces, 0).length, 0);
  const tail = SamplingPlanner.selectTail(traces, 0, true);
  assert.strictEqual(tail.length, 3);
  assert.ok(tail.every((trace) => trace.isError));
});

test('13 - Meta-monitoring Prometheus target health check', () => {
  assert.deepStrictEqual(MetaMonitoring.evaluateTargets([{ name: 'prometheus', up: true }]), {
    up: 1,
    down: 0,
    healthy: true,
  });
  assert.deepStrictEqual(
    MetaMonitoring.evaluateTargets([
      { name: 'prometheus', up: true },
      { name: 'tempo', up: false },
    ]),
    { up: 1, down: 1, healthy: false },
  );
});
