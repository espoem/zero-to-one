// Faithful copy of BoundedAgentExecutor from architecture/system-design/examples/lib/reliable-ai-core.ts
// with one seeded bug: the maxSteps ceiling uses > instead of >=, allowing one extra model step.
import {
  canonicalizeJson,
  type AgentBudgetConfig,
  type AgentExecutionResult,
  type AgentHaltReason,
  type AgentPlanStep,
  type AgentPrincipal,
  type OtelGenAiSpan,
  type ProviderCircuitBreakerRouter,
} from '../../../lib/reliable-ai-core.ts';

export class BoundedAgentExecutor {
  private readonly router: ProviderCircuitBreakerRouter;
  private readonly budget: AgentBudgetConfig;
  private readonly tools: ReadonlyMap<
    string,
    (
      args: Record<string, unknown>,
      principal: AgentPrincipal,
    ) => { output: string; durationMs: number }
  >;
  private readonly nowMs: () => number;
  private readonly advanceClockMs?: (ms: number) => void;
  private readonly fingerprintHasher: (input: string) => string;

  constructor(
    options: {
      router: ProviderCircuitBreakerRouter;
      budget: AgentBudgetConfig;
      tools: ReadonlyMap<
        string,
        (
          args: Record<string, unknown>,
          principal: AgentPrincipal,
        ) => { output: string; durationMs: number }
      >;
      nowMs?: () => number;
      advanceClockMs?: (ms: number) => void;
    },
    fingerprintHasher: (input: string) => string = (input) => input,
  ) {
    this.router = options.router;
    this.budget = options.budget;
    this.tools = options.tools;
    this.nowMs = options.nowMs ?? (() => 0);
    this.advanceClockMs = options.advanceClockMs;
    this.fingerprintHasher = fingerprintHasher;
  }

  public run(
    initialPrompt: string,
    principal: AgentPrincipal,
    parsePlan: (rawModelOutput: string) => AgentPlanStep,
  ): AgentExecutionResult {
    const startMs = this.nowMs();
    const spans: OtelGenAiSpan[] = [];
    const allowedToolsSet = new Set(principal.allowedTools);
    const callFingerprints = new Map<string, number>();

    let stepsExecuted = 0;
    let toolCallsExecuted = 0;
    let cumulativeTokens = 0;
    let cumulativeCostUsd = 0;
    let degradedUsed = false;
    let context = initialPrompt;

    const finish = (
      completed: boolean,
      haltReason: AgentHaltReason,
      answer?: string,
    ): AgentExecutionResult => ({
      completed,
      haltReason,
      ...(answer !== undefined ? { answer } : {}),
      stepsExecuted,
      toolCallsExecuted,
      cumulativeTokens,
      cumulativeCostUsd: Number(cumulativeCostUsd.toFixed(8)),
      degradedUsed,
      spans,
    });

    while (true) {
      if (this.nowMs() - startMs >= this.budget.maxWallClockMs) {
        return finish(false, 'WALL_CLOCK_TIMEOUT');
      }

      if (stepsExecuted > this.budget.maxSteps) {
        // Seeded bug: off-by-one allows one extra step.
        return finish(false, 'MAX_STEPS_EXCEEDED');
      }

      if (
        this.budget.maxCumulativeTokens !== undefined &&
        cumulativeTokens >= this.budget.maxCumulativeTokens
      ) {
        return finish(false, 'MAX_TOKENS_EXCEEDED');
      }

      if (cumulativeCostUsd >= this.budget.maxCumulativeCostUsd) {
        return finish(false, 'MAX_BUDGET_EXCEEDED');
      }

      const routed = this.router.route(context);
      stepsExecuted++;
      cumulativeTokens += routed.inputTokens + routed.outputTokens;
      cumulativeCostUsd += routed.costUsd;
      if (routed.degraded) degradedUsed = true;
      if (this.advanceClockMs) {
        this.advanceClockMs(routed.latencyMs);
      }

      spans.push({
        operationName: 'chat',
        providerName: routed.providerId,
        requestModel: routed.modelId,
        inputTokens: routed.inputTokens,
        outputTokens: routed.outputTokens,
        costUsd: routed.costUsd,
        durationMs: routed.latencyMs,
        status: routed.ok ? 'ok' : 'error',
        detail: routed.errorReason,
      });

      if (!routed.ok || routed.output === undefined) {
        return finish(false, 'ALL_PROVIDERS_UNAVAILABLE');
      }

      if (
        this.budget.maxCumulativeTokens !== undefined &&
        cumulativeTokens > this.budget.maxCumulativeTokens
      ) {
        return finish(false, 'MAX_TOKENS_EXCEEDED');
      }

      if (cumulativeCostUsd > this.budget.maxCumulativeCostUsd) {
        return finish(false, 'MAX_BUDGET_EXCEEDED');
      }

      const plan = parsePlan(routed.output);
      if (plan.kind === 'final_answer') {
        return finish(true, 'COMPLETED', plan.answer);
      }

      // Enforce Tool-Boundary Authorization against authenticated principal (OWASP LLM06)
      const { toolName, args } = plan.call;
      if (!allowedToolsSet.has(toolName) || !this.tools.has(toolName)) {
        spans.push({
          operationName: 'execute_tool',
          toolName,
          costUsd: 0,
          durationMs: 0,
          status: 'error',
          detail: 'UNAUTHORIZED_TOOL_CALL',
        });
        return finish(false, 'UNAUTHORIZED_TOOL_CALL');
      }

      if (toolCallsExecuted >= this.budget.maxToolCalls) {
        return finish(false, 'MAX_TOOL_CALLS_EXCEEDED');
      }

      // Cycle Detection: recursively sort all nested keys before SHA-256 hashing
      const canonicalArgs = canonicalizeJson(args);
      const fingerprint = this.fingerprintHasher(`${toolName}:${canonicalArgs}`);
      const seenCount = (callFingerprints.get(fingerprint) ?? 0) + 1;
      callFingerprints.set(fingerprint, seenCount);
      if (seenCount > this.budget.maxIdenticalCallRepeats) {
        return finish(false, 'CYCLE_DETECTED');
      }

      const toolFn = this.tools.get(toolName);
      if (!toolFn) {
        return finish(false, 'UNAUTHORIZED_TOOL_CALL');
      }

      const toolRes = toolFn(args, principal);
      toolCallsExecuted++;
      if (this.advanceClockMs) {
        this.advanceClockMs(toolRes.durationMs);
      }

      spans.push({
        operationName: 'execute_tool',
        toolName,
        costUsd: 0,
        durationMs: toolRes.durationMs,
        status: 'ok',
      });

      context = `${context}\n[tool:${toolName}] ${toolRes.output}`;
    }
  }
}
