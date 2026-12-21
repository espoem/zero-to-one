// Seeded-bug spec: mutant violates boundedAgentRespectsCeilings with a seeded bug, so exit 12 is expected.
// Bounds: one always-calling tool plan, one provider returning ok, maxSteps 1, maxToolCalls 5, maxIdenticalCallRepeats 5, one run.
// Unmodeled: SHA-256 fingerprint hashing (core uses injective canonical string), throw exceptions, degraded providers, and wall-clock ticks.
// Implementation: architecture/system-design/examples/lib/reliable-ai-core.ts (ProviderCircuitBreakerRouter, BoundedAgentExecutor; SHA-256 adapter in reliable-ai-models.ts).
import { BoundedAgentExecutor } from './mutants/bounded-agent-executor-bug.ts';
import { ProviderCircuitBreakerRouter } from '../../lib/reliable-ai-core.ts';

const router = new ProviderCircuitBreakerRouter(
  [
    {
      providerId: 'p1',
      modelId: 'm1',
      tier: 'deterministic_fallback',
      invoke: () => ({
        ok: true,
        output: 'call',
        latencyMs: 0,
        inputTokens: 0,
        outputTokens: 0,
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
const tools = new Map([['lookup', () => ({ output: 'x', durationMs: 0 })]]);
const executor = new BoundedAgentExecutor({
  router,
  budget: {
    maxSteps: 1,
    maxToolCalls: 5,
    maxCumulativeTokens: 10,
    maxCumulativeCostUsd: 1,
    maxWallClockMs: 1000,
    maxIdenticalCallRepeats: 5,
  },
  tools,
  nowMs: () => 0,
});
let ran = false;
let stepsExecuted = 0;
let toolCallsExecuted = 0;
let haltedByStepLimit = false;
let violation = false;

export const runAgent = () => {
  if (ran) return;
  const result = executor.run(
    'prompt',
    { principalId: 'p', tenantId: 't', allowedTools: ['lookup'] },
    () => ({ kind: 'tool_call', call: { toolName: 'lookup', args: { q: 'a' } } }),
  );
  stepsExecuted = result.stepsExecuted;
  toolCallsExecuted = result.toolCallsExecuted;
  haltedByStepLimit = !result.completed && result.haltReason === 'MAX_STEPS_EXCEEDED';
  if (result.stepsExecuted > 1 || result.toolCallsExecuted > 5) violation = true;
  if (result.cumulativeTokens > 10 || result.cumulativeCostUsd > 1) violation = true;
  ran = true;
};

// Invariant: [Module 25 §4.4](../../../modules/25-reliable-ai-systems.md#44-bounded-agent-loops-tool-boundary-authorization-and-owasp-llm-top-102025-mapping)
// A looping tool plan terminates at the maxSteps ceiling with stepsExecuted <= 1 and toolCallsExecuted <= 5.
export const boundedAgentRespectsCeilings = (): boolean => {
  if (violation) return false;
  if (!ran) return true;
  return (
    haltedByStepLimit &&
    stepsExecuted <= 1 &&
    toolCallsExecuted <= 5 &&
    stepsExecuted >= 0 &&
    toolCallsExecuted >= 0
  );
};
