import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  processInterruptionNotice,
  totalLatency,
  type InvocationMetrics,
  type SpotInstanceLifecycle,
} from './lib/06-compute-models.ts';

describe('Module 06: Compute Models & Autoscaling', () => {
  it('handles 2-minute spot/preemptible interruption notice window', () => {
    const instance: SpotInstanceLifecycle = {
      instanceId: 'i-spot-12345',
      interruptionNoticeReceived: true,
      timeRemainingSeconds: 0,
      drainingStatus: 'PENDING',
    };

    const updated = processInterruptionNotice(instance);
    assert.equal(updated.drainingStatus, 'DRAINING');
    assert.equal(updated.timeRemainingSeconds, 120);
  });

  it('demonstrates cold start vs warm execution in FaaS concurrency models', () => {
    const coldInvocation: InvocationMetrics = {
      isColdStart: true,
      initDurationMs: 450,
      executionDurationMs: 25,
    };
    const warmInvocation: InvocationMetrics = {
      isColdStart: false,
      initDurationMs: 0,
      executionDurationMs: 22,
    };

    assert.equal(totalLatency(coldInvocation), 475);
    assert.equal(totalLatency(warmInvocation), 22);
  });
});
