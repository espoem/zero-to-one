export interface SpotInstanceLifecycle {
  instanceId: string;
  interruptionNoticeReceived: boolean;
  timeRemainingSeconds: number;
  drainingStatus: 'PENDING' | 'DRAINING' | 'TERMINATED';
}

export function processInterruptionNotice(instance: SpotInstanceLifecycle): SpotInstanceLifecycle {
  if (instance.interruptionNoticeReceived) {
    return {
      ...instance,
      timeRemainingSeconds: 120,
      drainingStatus: 'DRAINING',
    };
  }
  return instance;
}

export interface InvocationMetrics {
  isColdStart: boolean;
  initDurationMs: number;
  executionDurationMs: number;
}

export function totalLatency(m: InvocationMetrics): number {
  return (m.isColdStart ? m.initDurationMs : 0) + m.executionDurationMs;
}
