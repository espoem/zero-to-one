// Faithful copy of PodProbeStateMachine from technologies/kubernetes/examples/ts/lib/kubernetes-model.ts
// with one seeded bug: liveness and readiness probes ignore the startup gate.
export interface ProbeConfig {
  initialDelaySeconds?: number;
  periodSeconds?: number;
  failureThreshold?: number;
  successThreshold?: number;
}

export class PodProbeStateMachine {
  public startupPassed = false;
  public isReady = false;
  public restartCount = 0;
  public consecutiveFailures = 0;
  public hasStartupProbe: boolean;
  public livenessConfig: ProbeConfig;

  constructor(hasStartupProbe: boolean, livenessConfig: ProbeConfig = { failureThreshold: 3 }) {
    this.hasStartupProbe = hasStartupProbe;
    this.livenessConfig = livenessConfig;
  }

  stepProbe(
    probeType: 'startup' | 'liveness' | 'readiness',
    success: boolean,
  ): { restarted: boolean; ready: boolean } {
    let restarted = false;

    if (probeType === 'startup') {
      if (success) {
        this.startupPassed = true;
      }
    } else if (probeType === 'liveness') {
      // Seeded bug: liveness evaluates even before the startup probe passes.
      if (!success) {
        this.consecutiveFailures++;
        if (this.consecutiveFailures >= (this.livenessConfig.failureThreshold ?? 3)) {
          this.restartCount++;
          this.consecutiveFailures = 0;
          restarted = true;
          this.isReady = false;
        }
      } else {
        this.consecutiveFailures = 0;
      }
    } else if (probeType === 'readiness') {
      // Seeded bug: readiness evaluates even before the startup probe passes.
      this.isReady = success;
    }

    return { restarted, ready: this.isReady };
  }
}
