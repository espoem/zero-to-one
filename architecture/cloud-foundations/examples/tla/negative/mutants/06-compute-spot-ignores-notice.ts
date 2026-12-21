export interface SpotInstanceLifecycle {
  instanceId: string;
  interruptionNoticeReceived: boolean;
  timeRemainingSeconds: number;
  drainingStatus: 'PENDING' | 'DRAINING' | 'TERMINATED';
}

export function processInterruptionNotice(instance: SpotInstanceLifecycle): SpotInstanceLifecycle {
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
