// Seeded-bug spec: mutant violates primaryBreakerOpensAndFastFails with a seeded bug, so exit 12 is expected.
// Bounds: providers p1 (always fails) and p2 (always succeeds), failureThreshold 1, openDuration 1000 ms, clock 0, at most 3 route calls.
// Unmodeled: timeouts, half-open probe concurrency, clock advance, >2 providers, and cost/token aggregation.
// Implementation: architecture/system-design/examples/lib/reliable-ai-core.ts (ProviderCircuitBreakerRouter).
import { ProviderCircuitBreakerRouter } from './mutants/provider-circuit-breaker-router-bug.ts';

const router = new ProviderCircuitBreakerRouter(
  [
    {
      providerId: 'p1',
      modelId: 'm1',
      tier: 'primary',
      invoke: () => ({
        ok: false,
        latencyMs: 0,
        inputTokens: 0,
        outputTokens: 0,
        costUsd: 0,
        errorReason: 'DOWN',
      }),
    },
    {
      providerId: 'p2',
      modelId: 'm2',
      tier: 'secondary',
      invoke: () => ({
        ok: true,
        output: 'ok',
        latencyMs: 0,
        inputTokens: 1,
        outputTokens: 1,
        costUsd: 0,
      }),
    },
  ],
  {
    failureThreshold: 1,
    openDurationMs: 1000,
    halfOpenSuccessesRequired: 1,
    maxHalfOpenProbes: 1,
    timeoutMs: 100,
  },
  () => 0,
);
let routes = 0;
let violation = false;

export const routeOnce = () => {
  if (routes >= 3) return;
  const res = router.route('prompt');
  if (routes === 0) {
    if (!res.ok || res.providerId !== 'p2' || !res.degraded) violation = true;
    if (res.attemptedProviders.length !== 2) violation = true;
  } else {
    if (!res.ok || res.providerId !== 'p2') violation = true;
    if (res.attemptedProviders.length !== 1) violation = true;
  }
  routes += 1;
};

// Invariant: [Module 25 §4.3](../../../modules/25-reliable-ai-systems.md#43-multi-provider-bulkhead-circuit-breakers-and-degradation-ladders)
// After one primary failure the breaker opens and later calls fast-fail directly to the secondary fallback.
export const primaryBreakerOpensAndFastFails = (): boolean => {
  if (violation) return false;
  if (routes === 0) return true;
  return router.getCircuitState('p1') === 'OPEN';
};
