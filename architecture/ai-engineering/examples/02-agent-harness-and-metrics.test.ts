import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import {
  type McpSessionContext,
  dispatchMcpRequest,
  type AgentStepAction,
  type HarnessBudget,
  runBoundedAgentLoop,
  type AgentTaskTrace,
  computeAgentMetrics,
} from './lib/02-agent-harness.ts';

describe('Bounded Agent Harness, MCP 2026-07-28 MRTR & 8 Operational Metrics', () => {
  it('enforces MCP 2026-07-28 _meta, tool allowlists, MRTR requestState binding, and new id rule', () => {
    const ctx: McpSessionContext = {
      principalId: 'user-42',
      allowedTools: new Set(['lookup_order', 'issue_refund']),
      seenIds: new Set<string>(),
      pendingStates: new Map(),
      hostApprovedStates: new Map(),
      nowMs: 1_000_000,
    };

    // Missing _meta protocolVersion -> -32602
    const badMeta = dispatchMcpRequest(
      {
        jsonrpc: '2.0',
        id: 'req-0',
        method: 'tools/call',
        params: { name: 'lookup_order', arguments: { id: 'ORD-1' } },
      },
      ctx,
    );
    assert.equal(badMeta.error?.code, -32602);

    // Negative: client cannot bypass round 1 by sending spoofed inputResponses.approvedBy with no server state
    const spoofedBypass = dispatchMcpRequest(
      {
        jsonrpc: '2.0',
        id: 'req-spoof-1',
        method: 'tools/call',
        _meta: {
          'io.modelcontextprotocol/protocolVersion': '2026-07-28',
          clientCapabilities: { elicitation: {} },
        },
        params: {
          name: 'issue_refund',
          arguments: { orderId: 'ORD-1', amountCents: 2500 },
          requestState: 'forged-state',
          inputResponses: { approvedBy: 'supervisor-9' },
        },
      },
      ctx,
    );
    assert.equal(spoofedBypass.error?.code, -32602);

    // Step 1 of MRTR: returns input_required + opaque requestState
    const step1 = dispatchMcpRequest(
      {
        jsonrpc: '2.0',
        id: 'req-1',
        method: 'tools/call',
        _meta: {
          'io.modelcontextprotocol/protocolVersion': '2026-07-28',
          clientCapabilities: { elicitation: {} },
        },
        params: { name: 'issue_refund', arguments: { orderId: 'ORD-1', amountCents: 2500 } },
      },
      ctx,
    );
    assert.equal(step1.result?.resultType, 'input_required');
    const state1 = step1.result?.requestState;
    assert.ok(state1);

    // Host supervisor approves state1, then client tries tampering amountCents from 2500 -> 250000
    ctx.hostApprovedStates.set(state1, 'supervisor-9');
    const tamperedArgs = dispatchMcpRequest(
      {
        jsonrpc: '2.0',
        id: 'req-tamper',
        method: 'tools/call',
        _meta: {
          'io.modelcontextprotocol/protocolVersion': '2026-07-28',
          clientCapabilities: { elicitation: {} },
        },
        params: {
          name: 'issue_refund',
          arguments: { orderId: 'ORD-1', amountCents: 250000 },
          requestState: state1,
          inputResponses: { approved: true },
        },
      },
      ctx,
    );
    assert.equal(tamperedArgs.error?.code, -32602);

    // Re-initiate legitimate MRTR flow, verify reused id fails (-32600), and fresh id succeeds with host approver
    const step1b = dispatchMcpRequest(
      {
        jsonrpc: '2.0',
        id: 'req-1b',
        method: 'tools/call',
        _meta: {
          'io.modelcontextprotocol/protocolVersion': '2026-07-28',
          clientCapabilities: { elicitation: {} },
        },
        params: { name: 'issue_refund', arguments: { orderId: 'ORD-1', amountCents: 2500 } },
      },
      ctx,
    );
    const state1b = step1b.result?.requestState ?? '';
    ctx.hostApprovedStates.set(state1b, 'supervisor-9');

    const reusedId = dispatchMcpRequest(
      {
        jsonrpc: '2.0',
        id: 'req-1b',
        method: 'tools/call',
        _meta: {
          'io.modelcontextprotocol/protocolVersion': '2026-07-28',
          clientCapabilities: { elicitation: {} },
        },
        params: {
          name: 'issue_refund',
          arguments: { orderId: 'ORD-1', amountCents: 2500 },
          requestState: state1b,
        },
      },
      ctx,
    );
    assert.equal(reusedId.error?.code, -32600);

    const forbidden = dispatchMcpRequest(
      {
        jsonrpc: '2.0',
        id: 'req-forbidden',
        method: 'tools/call',
        _meta: {
          'io.modelcontextprotocol/protocolVersion': '2026-07-28',
          clientCapabilities: { elicitation: {} },
        },
        params: { name: 'drop_database', arguments: {} },
      },
      ctx,
    );
    assert.equal(forbidden.error?.code, -32601);

    const step2 = dispatchMcpRequest(
      {
        jsonrpc: '2.0',
        id: 'req-2',
        method: 'tools/call',
        _meta: {
          'io.modelcontextprotocol/protocolVersion': '2026-07-28',
          clientCapabilities: { elicitation: {} },
        },
        params: {
          name: 'issue_refund',
          arguments: { orderId: 'ORD-1', amountCents: 2500 },
          requestState: state1b,
          inputResponses: { approvedBy: 'forged-client-claim' }, // ignored in favor of hostApprovedStates
        },
      },
      ctx,
    );
    assert.equal(step2.result?.resultType, 'complete');
    assert.equal(step2.result?.structuredContent?.['approvedBy'], 'supervisor-9');
  });

  it('halts runaway duplicate loops, enforces deadline/tool budgets, and supports checkpointed action-bound HITL resume', () => {
    const budget: HarnessBudget = {
      maxSteps: 10,
      maxTools: 10,
      maxCostUsd: 1.0,
      maxDurationMs: 2000,
      cycleThreshold: 2,
    };
    const allowed = new Set(['fetch_page', 'approve_wire']);

    const infiniteLoop: AgentStepAction[] = Array.from({ length: 8 }, () => ({
      kind: 'tool',
      toolName: 'fetch_page',
      args: { cursor: 'stale-cursor', page: 1 },
      stepCostUsd: 0.02,
      durationMs: 50,
    }));

    const loopResult = runBoundedAgentLoop(budget, allowed, infiniteLoop);
    assert.equal(loopResult.status, 'CYCLE_DETECTED');
    assert.equal(loopResult.stepsExecuted, 3);

    // Wall-clock deadline exceeded check
    const slowPlan: AgentStepAction[] = [
      {
        kind: 'tool',
        toolName: 'fetch_page',
        args: { page: 1 },
        stepCostUsd: 0.01,
        durationMs: 1200,
      },
      {
        kind: 'tool',
        toolName: 'fetch_page',
        args: { page: 2 },
        stepCostUsd: 0.01,
        durationMs: 1000,
      },
    ];
    assert.equal(runBoundedAgentLoop(budget, allowed, slowPlan).status, 'DEADLINE_EXCEEDED');

    // Tool budget exhaustion check
    assert.equal(
      runBoundedAgentLoop({ ...budget, maxTools: 1 }, allowed, [
        { kind: 'tool', toolName: 'fetch_page', args: { p: 1 }, stepCostUsd: 0.01 },
        { kind: 'tool', toolName: 'fetch_page', args: { p: 2 }, stepCostUsd: 0.01 },
      ]).status,
      'TOOL_BUDGET_EXHAUSTED',
    );

    // HITL interrupt before approve_wire, then resume from checkpoint using only the exact approved actionHash
    const hitlPlan: AgentStepAction[] = [
      { kind: 'tool', toolName: 'fetch_page', args: { id: 'claim-9' }, stepCostUsd: 0.01 },
      {
        kind: 'tool',
        toolName: 'approve_wire',
        args: { amountCents: 50000 },
        stepCostUsd: 0.01,
        requiresApproval: true,
      },
      { kind: 'finish', stepCostUsd: 0.01 },
    ];

    const paused = runBoundedAgentLoop(budget, allowed, hitlPlan);
    assert.equal(paused.status, 'HITL_INTERRUPT');
    assert.equal(paused.interruptPayload?.tool, 'approve_wire');
    assert.equal(paused.checkpoint?.nextIndex, 1);

    // Approving a different actionHash stays blocked at step 1
    const wrongApproval = runBoundedAgentLoop(budget, allowed, hitlPlan, {
      approvedActionHashes: new Set(['wrong-hash']),
      checkpoint: paused.checkpoint,
    });
    assert.equal(wrongApproval.status, 'HITL_INTERRUPT');

    // Exact actionHash resumes from checkpoint (step 1) without re-executing step 0
    const resumed = runBoundedAgentLoop(budget, allowed, hitlPlan, {
      approvedActionHashes: new Set([paused.interruptPayload!.actionHash]),
      checkpoint: paused.checkpoint,
    });
    assert.equal(resumed.status, 'COMPLETED');
    assert.equal(resumed.stepsExecuted, 3);
    assert.equal(resumed.toolsCalled, 2);
  });

  it('computes all 8 agent operational metrics including p50/p90 TTR and preserves rate bounds [0, 1]', () => {
    const traces: AgentTaskTrace[] = [
      {
        succeeded: true,
        correctToolCalls: 3,
        totalToolCalls: 3,
        steps: 4,
        escalatedToHuman: false,
        guardrailHits: 0,
        totalActions: 4,
        humanOverrides: 0,
        agentProposals: 1,
        inputTokens: 4000,
        outputTokens: 500,
        toolCallCostUsd: 0.01,
        resolveMs: 3200,
      },
      {
        succeeded: false,
        correctToolCalls: 1,
        totalToolCalls: 2,
        steps: 6,
        escalatedToHuman: true,
        guardrailHits: 1,
        totalActions: 6,
        humanOverrides: 1,
        agentProposals: 1,
        inputTokens: 6000,
        outputTokens: 1500,
        toolCallCostUsd: 0.03,
        resolveMs: 8800,
      },
    ];

    const summary = computeAgentMetrics(traces, 0.000002, 0.00001);
    assert.equal(summary.taskSuccessRate, 0.5);
    assert.equal(summary.toolAccuracy, 0.8);
    assert.equal(summary.stepsPerTask, 5);
    assert.equal(summary.escalationRate, 0.5);
    assert.equal(summary.guardrailHitRate, 0.1);
    assert.equal(summary.overrideRate, 0.5);
    assert.ok(Math.abs(summary.costPerTaskUsd - 0.04) < 1e-9);
    assert.equal(summary.p50TimeToResolveMs, 3200);
    assert.equal(summary.p90TimeToResolveMs, 8800);

    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            succeeded: fc.boolean(),
            correctToolCalls: fc.nat({ max: 10 }),
            totalToolCalls: fc.nat({ max: 10 }),
            steps: fc.integer({ min: 1, max: 20 }),
            escalatedToHuman: fc.boolean(),
            guardrailHits: fc.nat({ max: 5 }),
            totalActions: fc.integer({ min: 1, max: 20 }),
            humanOverrides: fc.nat({ max: 5 }),
            agentProposals: fc.integer({ min: 1, max: 10 }),
            inputTokens: fc.nat({ max: 10000 }),
            outputTokens: fc.nat({ max: 5000 }),
            toolCallCostUsd: fc.double({ min: 0, max: 1, noNaN: true }),
            resolveMs: fc.integer({ min: 50, max: 30000 }),
          }),
          { minLength: 1, maxLength: 10 },
        ),
        (randTraces) => {
          const normalized = randTraces.map((t) => ({
            ...t,
            correctToolCalls: Math.min(t.correctToolCalls, t.totalToolCalls),
            guardrailHits: Math.min(t.guardrailHits, t.totalActions),
            humanOverrides: Math.min(t.humanOverrides, t.agentProposals),
          }));
          const m = computeAgentMetrics(normalized, 0.000001, 0.000005);
          assert.ok(m.taskSuccessRate >= 0 && m.taskSuccessRate <= 1);
          assert.ok(m.toolAccuracy >= 0 && m.toolAccuracy <= 1);
          assert.ok(m.escalationRate >= 0 && m.escalationRate <= 1);
          assert.ok(m.guardrailHitRate >= 0 && m.guardrailHitRate <= 1);
          assert.ok(m.overrideRate >= 0 && m.overrideRate <= 1);
          assert.ok(m.costPerTaskUsd >= 0);
          assert.ok(m.p90TimeToResolveMs >= m.p50TimeToResolveMs);
        },
      ),
    );
  });
});
