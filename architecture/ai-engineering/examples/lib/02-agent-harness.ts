import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import {
  dispatchMcpRequestWith,
  runBoundedAgentLoopWith,
  type AgentStepAction,
  type HarnessBudget,
  type HarnessCheckpoint,
  type HarnessRunResult,
  type HarnessIdentitySources,
  type McpSessionContext,
  type McpToolRequest,
  type McpToolResponse,
} from './02-agent-harness-core.ts';

export * from './02-agent-harness-core.ts';

export function hashAction(toolName: string, args: Record<string, unknown>): string {
  const keys = Object.keys(args).sort();
  const canonical: Record<string, unknown> = {};
  for (const k of keys) canonical[k] = args[k];
  return createHash('sha256')
    .update(`${toolName}:${JSON.stringify(canonical)}`)
    .digest('hex');
}

const NODE_IDENTITY_SOURCES: HarnessIdentitySources = { hashAction, newNonce: () => randomUUID() };

export function dispatchMcpRequest(req: McpToolRequest, ctx: McpSessionContext): McpToolResponse {
  return dispatchMcpRequestWith(req, ctx, NODE_IDENTITY_SOURCES);
}

export function runBoundedAgentLoop(
  budget: HarnessBudget,
  allowedTools: ReadonlySet<string>,
  plannedActions: readonly AgentStepAction[],
  options?: {
    approvedActionHashes?: ReadonlySet<string>;
    checkpoint?: HarnessCheckpoint;
  },
): HarnessRunResult {
  return runBoundedAgentLoopWith(hashAction, budget, allowedTools, plannedActions, options);
}

export interface AgentTaskTrace {
  succeeded: boolean;
  correctToolCalls: number;
  totalToolCalls: number;
  steps: number;
  escalatedToHuman: boolean;
  guardrailHits: number;
  totalActions: number;
  humanOverrides: number;
  agentProposals: number;
  inputTokens: number;
  outputTokens: number;
  toolCallCostUsd: number;
  resolveMs: number;
}

export interface AgentMetricsSummary {
  taskSuccessRate: number;
  toolAccuracy: number;
  stepsPerTask: number;
  escalationRate: number;
  guardrailHitRate: number;
  overrideRate: number;
  costPerTaskUsd: number;
  p50TimeToResolveMs: number;
  p90TimeToResolveMs: number;
}

export function percentile(sorted: readonly number[], p: number): number {
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx] ?? 0;
}

export function computeAgentMetrics(
  traces: readonly AgentTaskTrace[],
  pricePerInputToken: number,
  pricePerOutputToken: number,
): AgentMetricsSummary {
  const n = traces.length;
  assert.ok(n > 0, 'At least one trace is required');

  let successes = 0;
  let correctTools = 0;
  let totalTools = 0;
  let totalSteps = 0;
  let escalations = 0;
  let guardrailHits = 0;
  let totalActions = 0;
  let overrides = 0;
  let proposals = 0;
  let totalCost = 0;
  const resolveTimes: number[] = [];

  for (const t of traces) {
    if (t.succeeded) successes++;
    correctTools += t.correctToolCalls;
    totalTools += t.totalToolCalls;
    totalSteps += t.steps;
    if (t.escalatedToHuman) escalations++;
    guardrailHits += t.guardrailHits;
    totalActions += t.totalActions;
    overrides += t.humanOverrides;
    proposals += t.agentProposals;
    totalCost +=
      t.inputTokens * pricePerInputToken + t.outputTokens * pricePerOutputToken + t.toolCallCostUsd;
    resolveTimes.push(t.resolveMs);
  }
  resolveTimes.sort((a, b) => a - b);

  return {
    taskSuccessRate: successes / n,
    toolAccuracy: totalTools === 0 ? 1 : correctTools / totalTools,
    stepsPerTask: totalSteps / n,
    escalationRate: escalations / n,
    guardrailHitRate: totalActions === 0 ? 0 : guardrailHits / totalActions,
    overrideRate: proposals === 0 ? 0 : overrides / proposals,
    costPerTaskUsd: totalCost / n,
    p50TimeToResolveMs: percentile(resolveTimes, 50),
    p90TimeToResolveMs: percentile(resolveTimes, 90),
  };
}
