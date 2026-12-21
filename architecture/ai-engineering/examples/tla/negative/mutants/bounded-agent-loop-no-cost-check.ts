// Seeded-bug copy of runBoundedAgentLoopWith (lib/02-agent-harness-core.ts) without the cost pre-check.
import type {
  AgentStepAction,
  HarnessBudget,
  HarnessCheckpoint,
  HarnessIdentitySources,
  HarnessRunResult,
} from '../../../lib/02-agent-harness-core.ts';

export function runBoundedAgentLoopWith(
  hashAction: HarnessIdentitySources['hashAction'],
  budget: HarnessBudget,
  allowedTools: ReadonlySet<string>,
  plannedActions: readonly AgentStepAction[],
  options?: {
    approvedActionHashes?: ReadonlySet<string>;
    checkpoint?: HarnessCheckpoint;
  },
): HarnessRunResult {
  let stepsExecuted = options?.checkpoint?.stepsExecuted ?? 0;
  let toolsCalled = options?.checkpoint?.toolsCalled ?? 0;
  let totalCostUsd = options?.checkpoint?.totalCostUsd ?? 0;
  let elapsedMs = options?.checkpoint?.elapsedMs ?? 0;
  const startIdx = options?.checkpoint?.nextIndex ?? 0;
  const approvedHashes = options?.approvedActionHashes ?? new Set<string>();
  const actionCounts = new Map<string, number>();

  for (let idx = startIdx; idx < plannedActions.length; idx++) {
    const action = plannedActions[idx]!;
    if (stepsExecuted >= budget.maxSteps) {
      return {
        status: 'STEP_BUDGET_EXHAUSTED',
        stepsExecuted,
        toolsCalled,
        totalCostUsd,
        elapsedMs,
      };
    }
    // SEEDED BUG: the cost-budget pre-check is missing, so spend can exceed maxCostUsd.
    const stepDuration = action.durationMs ?? 100;
    if (elapsedMs + stepDuration > budget.maxDurationMs) {
      return { status: 'DEADLINE_EXCEEDED', stepsExecuted, toolsCalled, totalCostUsd, elapsedMs };
    }

    const toolName = action.toolName ?? 'unknown';
    const args = action.args ?? {};
    const actionHash = hashAction(toolName, args);

    if (
      action.kind === 'hitl_pause' ||
      (action.requiresApproval && !approvedHashes.has(actionHash))
    ) {
      return {
        status: 'HITL_INTERRUPT',
        stepsExecuted,
        toolsCalled,
        totalCostUsd,
        elapsedMs,
        checkpoint: {
          nextIndex: idx,
          stepsExecuted,
          toolsCalled,
          totalCostUsd,
          elapsedMs,
          pendingActionHash: actionHash,
        },
        interruptPayload: { tool: toolName, args, actionHash },
      };
    }

    stepsExecuted++;
    totalCostUsd += action.stepCostUsd;
    elapsedMs += stepDuration;

    if (action.kind === 'finish') {
      return { status: 'COMPLETED', stepsExecuted, toolsCalled, totalCostUsd, elapsedMs };
    }

    if (action.kind === 'tool') {
      if (toolsCalled >= budget.maxTools) {
        return {
          status: 'TOOL_BUDGET_EXHAUSTED',
          stepsExecuted,
          toolsCalled,
          totalCostUsd,
          elapsedMs,
        };
      }
      if (!allowedTools.has(action.toolName ?? '')) {
        continue; // Blocked by host permission gate (counted as guardrail hit in telemetry)
      }
      const count = (actionCounts.get(actionHash) ?? 0) + 1;
      actionCounts.set(actionHash, count);
      if (count > budget.cycleThreshold) {
        return { status: 'CYCLE_DETECTED', stepsExecuted, toolsCalled, totalCostUsd, elapsedMs };
      }
      toolsCalled++;
    }
  }

  return { status: 'PLAN_EXHAUSTED', stepsExecuted, toolsCalled, totalCostUsd, elapsedMs };
}
