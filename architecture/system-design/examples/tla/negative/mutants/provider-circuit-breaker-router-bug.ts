// Faithful copy of ProviderCircuitBreakerRouter from architecture/system-design/examples/lib/reliable-ai-core.ts
// with one seeded bug: consecutiveFailures >= failureThreshold is changed to >, so the breaker stays CLOSED at the threshold.
import type {
  CircuitState,
  ProviderBreakerConfig,
  ProviderOutcome,
  ProviderTarget,
  RoutedInferenceResult,
} from '../../../lib/reliable-ai-core.ts';

interface BreakerRuntimeState {
  state: CircuitState;
  consecutiveFailures: number;
  openedAtMs: number;
  halfOpenSuccesses: number;
  inFlightHalfOpenProbes: number;
}

export class ProviderCircuitBreakerRouter {
  private readonly targets: readonly ProviderTarget[];
  private readonly config: ProviderBreakerConfig;
  private readonly nowMs: () => number;
  private readonly states = new Map<string, BreakerRuntimeState>();

  constructor(
    targets: readonly ProviderTarget[],
    config: ProviderBreakerConfig,
    nowMs: () => number = () => 0,
  ) {
    if (targets.length === 0) {
      throw new RangeError('At least one provider target is required');
    }
    this.targets = targets;
    this.config = config;
    this.nowMs = nowMs;
    for (const target of targets) {
      this.states.set(target.providerId, {
        state: 'CLOSED',
        consecutiveFailures: 0,
        openedAtMs: 0,
        halfOpenSuccesses: 0,
        inFlightHalfOpenProbes: 0,
      });
    }
  }

  public getCircuitState(providerId: string): CircuitState {
    const runtime = this.states.get(providerId);
    if (!runtime) throw new Error(`Unknown provider: ${providerId}`);
    if (
      runtime.state === 'OPEN' &&
      this.nowMs() - runtime.openedAtMs >= this.config.openDurationMs
    ) {
      return 'HALF_OPEN';
    }
    return runtime.state;
  }

  public route(prompt: string): RoutedInferenceResult {
    const attemptedProviders: string[] = [];
    let cumulativeCostUsd = 0;
    let cumulativeInputTokens = 0;
    let cumulativeOutputTokens = 0;
    let cumulativeLatencyMs = 0;
    let lastError = 'ALL_PROVIDERS_UNAVAILABLE';

    for (let idx = 0; idx < this.targets.length; idx++) {
      const target = this.targets[idx];
      if (!target) continue;
      const runtime = this.states.get(target.providerId);
      if (!runtime) continue;

      const now = this.nowMs();
      if (runtime.state === 'OPEN') {
        if (now - runtime.openedAtMs < this.config.openDurationMs) {
          continue; // Fast-fail to next target in degradation ladder
        }
        runtime.state = 'HALF_OPEN';
        runtime.halfOpenSuccesses = 0;
        runtime.inFlightHalfOpenProbes = 0;
      }

      if (
        runtime.state === 'HALF_OPEN' &&
        runtime.inFlightHalfOpenProbes >= this.config.maxHalfOpenProbes
      ) {
        continue; // Bound concurrent probes during recovery
      }

      attemptedProviders.push(target.providerId);
      if (runtime.state === 'HALF_OPEN') {
        runtime.inFlightHalfOpenProbes++;
      }

      let outcome: ProviderOutcome;
      try {
        outcome = target.invoke(prompt);
      } catch (err) {
        outcome = {
          ok: false,
          latencyMs: 0,
          inputTokens: 0,
          outputTokens: 0,
          costUsd: 0,
          errorReason: err instanceof Error ? err.message : 'PROVIDER_EXCEPTION',
        };
      } finally {
        if (runtime.state === 'HALF_OPEN' && runtime.inFlightHalfOpenProbes > 0) {
          runtime.inFlightHalfOpenProbes--;
        }
      }

      cumulativeCostUsd += outcome.costUsd;
      cumulativeInputTokens += outcome.inputTokens;
      cumulativeOutputTokens += outcome.outputTokens;
      cumulativeLatencyMs += outcome.latencyMs;

      // Outcome-aware failure classification: timeouts count as failures even if provider returns ok
      const timedOut = outcome.latencyMs > this.config.timeoutMs;
      const succeeded = outcome.ok && !timedOut;

      if (succeeded) {
        if (runtime.state === 'HALF_OPEN') {
          runtime.halfOpenSuccesses++;
          if (runtime.halfOpenSuccesses >= this.config.halfOpenSuccessesRequired) {
            runtime.state = 'CLOSED';
            runtime.consecutiveFailures = 0;
            runtime.halfOpenSuccesses = 0;
          }
        } else {
          runtime.consecutiveFailures = 0;
        }

        return {
          ok: true,
          providerId: target.providerId,
          modelId: target.modelId,
          degraded: idx > 0,
          output: outcome.output,
          costUsd: Number(cumulativeCostUsd.toFixed(8)),
          inputTokens: cumulativeInputTokens,
          outputTokens: cumulativeOutputTokens,
          latencyMs: cumulativeLatencyMs,
          attemptedProviders,
        };
      }

      // Failure path: update breaker state and fall through to next provider in ladder
      lastError = timedOut ? 'PROVIDER_TIMEOUT' : (outcome.errorReason ?? 'PROVIDER_FAILURE');
      if (runtime.state === 'HALF_OPEN') {
        runtime.state = 'OPEN';
        runtime.openedAtMs = now;
        runtime.halfOpenSuccesses = 0;
      } else {
        runtime.consecutiveFailures++;
        if (runtime.consecutiveFailures > this.config.failureThreshold) {
          // Seeded bug: off-by-one threshold never opens at failureThreshold.
          runtime.state = 'OPEN';
          runtime.openedAtMs = now;
        }
      }
    }

    return {
      ok: false,
      providerId: 'none',
      modelId: 'none',
      degraded: true,
      costUsd: Number(cumulativeCostUsd.toFixed(8)),
      inputTokens: cumulativeInputTokens,
      outputTokens: cumulativeOutputTokens,
      latencyMs: cumulativeLatencyMs,
      attemptedProviders,
      errorReason: lastError,
    };
  }
}
