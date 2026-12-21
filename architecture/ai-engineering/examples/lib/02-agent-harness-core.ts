// Crypto-free core of the MCP dispatcher and bounded agent harness. The digest and nonce
// sources are injected so TLA-ts specs can import this file; 02-agent-harness.ts binds them
// to SHA-256 and randomUUID and re-exports the public API unchanged.

export interface HarnessIdentitySources {
  hashAction: (toolName: string, args: Record<string, unknown>) => string;
  newNonce: () => string;
}

export interface McpMeta {
  'io.modelcontextprotocol/protocolVersion'?: string;
  clientInfo?: { name: string; version: string };
  clientCapabilities?: Record<string, unknown>;
  traceparent?: string;
}

export interface McpToolRequest {
  jsonrpc: '2.0';
  id: string;
  method: 'tools/call';
  _meta?: McpMeta;
  params: {
    name: string;
    arguments: Record<string, unknown>;
    requestState?: string;
    inputResponses?: Record<string, unknown>;
  };
}

export interface McpToolResponse {
  jsonrpc: '2.0';
  id: string;
  result?: {
    resultType: 'complete' | 'input_required';
    requestState?: string;
    structuredContent?: Record<string, unknown>;
    isError?: boolean;
  };
  error?: {
    code: number;
    message: string;
  };
}

export interface PendingMcpApproval {
  tool: string;
  argsHash: string;
  principalId: string;
  expiresAtMs: number;
}

export interface McpSessionContext {
  principalId: string;
  allowedTools: ReadonlySet<string>;
  seenIds: Set<string>;
  pendingStates: Map<string, PendingMcpApproval>;
  hostApprovedStates: Map<string, string>; // requestState -> verified approver principal
  nowMs?: number;
}

export function dispatchMcpRequestWith(
  req: McpToolRequest,
  ctx: McpSessionContext,
  ids: HarnessIdentitySources,
): McpToolResponse {
  // Stateless MCP 2026-07-28 required _meta validation
  if (!req._meta?.['io.modelcontextprotocol/protocolVersion'] || !req._meta?.clientCapabilities) {
    return {
      jsonrpc: '2.0',
      id: req.id,
      error: {
        code: -32602,
        message: 'Missing required _meta protocolVersion or clientCapabilities',
      },
    };
  }

  if (ctx.seenIds.has(req.id)) {
    return {
      jsonrpc: '2.0',
      id: req.id,
      error: {
        code: -32600,
        message: 'Duplicate JSON-RPC id: MRTR retries must allocate a new id',
      },
    };
  }
  ctx.seenIds.add(req.id);

  if (!ctx.allowedTools.has(req.params.name)) {
    return {
      jsonrpc: '2.0',
      id: req.id,
      error: { code: -32601, message: `Forbidden tool invocation: ${req.params.name}` },
    };
  }

  if (req.params.name === 'issue_refund') {
    const argsHash = ids.hashAction(req.params.name, req.params.arguments);
    const now = ctx.nowMs ?? 1_000_000;
    const stateToken = req.params.requestState;

    // Never trust client-supplied inputResponses.approvedBy without a matching host-verified requestState
    if (!stateToken) {
      const nonce = `state_${ids.newNonce()}`;
      ctx.pendingStates.set(nonce, {
        tool: req.params.name,
        argsHash,
        principalId: ctx.principalId,
        expiresAtMs: now + 300_000,
      });
      return {
        jsonrpc: '2.0',
        id: req.id,
        result: {
          resultType: 'input_required',
          requestState: nonce,
          structuredContent: { prompt: 'HITL supervisor approval required for refund' },
        },
      };
    }

    const pending = ctx.pendingStates.get(stateToken);
    ctx.pendingStates.delete(stateToken); // Single-use token
    const verifiedApprover = ctx.hostApprovedStates.get(stateToken);
    ctx.hostApprovedStates.delete(stateToken);

    if (
      !pending ||
      now > pending.expiresAtMs ||
      pending.tool !== req.params.name ||
      pending.argsHash !== argsHash ||
      pending.principalId !== ctx.principalId ||
      !verifiedApprover
    ) {
      return {
        jsonrpc: '2.0',
        id: req.id,
        error: {
          code: -32602,
          message: 'Invalid, expired, replayed, or argument-mismatched MRTR requestState',
        },
      };
    }

    return {
      jsonrpc: '2.0',
      id: req.id,
      result: {
        resultType: 'complete',
        structuredContent: {
          status: 'executed',
          tool: req.params.name,
          approvedBy: verifiedApprover,
        },
      },
    };
  }

  return {
    jsonrpc: '2.0',
    id: req.id,
    result: {
      resultType: 'complete',
      structuredContent: { status: 'executed', tool: req.params.name },
    },
  };
}

export type HarnessTerminationReason =
  | 'COMPLETED'
  | 'STEP_BUDGET_EXHAUSTED'
  | 'TOOL_BUDGET_EXHAUSTED'
  | 'COST_BUDGET_EXHAUSTED'
  | 'DEADLINE_EXCEEDED'
  | 'CYCLE_DETECTED'
  | 'HITL_INTERRUPT'
  | 'PLAN_EXHAUSTED';

export interface AgentStepAction {
  kind: 'tool' | 'finish' | 'hitl_pause';
  toolName?: string;
  args?: Record<string, unknown>;
  stepCostUsd: number;
  durationMs?: number;
  requiresApproval?: boolean;
}

export interface HarnessBudget {
  maxSteps: number;
  maxTools: number;
  maxCostUsd: number;
  maxDurationMs: number;
  cycleThreshold: number;
}

export interface HarnessCheckpoint {
  nextIndex: number;
  stepsExecuted: number;
  toolsCalled: number;
  totalCostUsd: number;
  elapsedMs: number;
  pendingActionHash?: string;
}

export interface HarnessRunResult {
  status: HarnessTerminationReason;
  stepsExecuted: number;
  toolsCalled: number;
  totalCostUsd: number;
  elapsedMs: number;
  checkpoint?: HarnessCheckpoint;
  interruptPayload?: { tool: string; args: Record<string, unknown>; actionHash: string };
}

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
    if (totalCostUsd + action.stepCostUsd > budget.maxCostUsd) {
      return {
        status: 'COST_BUDGET_EXHAUSTED',
        stepsExecuted,
        toolsCalled,
        totalCostUsd,
        elapsedMs,
      };
    }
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
