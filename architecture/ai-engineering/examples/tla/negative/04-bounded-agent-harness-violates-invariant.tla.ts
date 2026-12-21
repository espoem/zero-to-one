// Seeded-bug spec (expected exit 12): the mutant runBoundedAgentLoopWith drops the cost pre-check, so harnessStaysBoundedAndResumable fails.
// Bounds: plans of at most 3 actions; action kind in {tool, finish, hitl_pause}; tool in {search, forbidden};
// step cost in {0, 1} USD; maxSteps in {1, 2}; maxTools in {0, 1}; maxCostUsd fixed at 1; cycleThreshold 1;
// every step uses the 100 ms default duration against maxDurationMs 1000; one run per plan.
// Unmodeled: real model calls, wall-clock time, checkpoint resume with approvals, fractional costs,
// SHA-256 digests (the action key is injected as the tool name because every modeled call has empty args).
// Implementation: architecture/ai-engineering/examples/lib/02-agent-harness-core.ts (runBoundedAgentLoopWith).
import { runBoundedAgentLoopWith } from './mutants/bounded-agent-loop-no-cost-check.ts';
import type { AgentStepAction, HarnessRunResult } from '../../lib/02-agent-harness-core.ts';

const actionKey = (toolName: string): string => toolName;

let plan: AgentStepAction[] = [];
let ran = false;
let maxSteps = 0;
let maxTools = 0;
let maxCostUsd = 0;
let result: HarnessRunResult | undefined = undefined;

export const appendAction = (
  kind: 'tool' | 'finish' | 'hitl_pause',
  toolName: 'search' | 'forbidden',
  stepCostUsd: 0 | 1,
) => {
  if (ran || plan.length >= 3) return;
  plan = [...plan, { kind, toolName, args: {}, stepCostUsd }];
};

export const run = (steps: 1 | 2, tools: 0 | 1) => {
  if (ran || plan.length === 0) return;
  maxSteps = steps;
  maxTools = tools;
  maxCostUsd = 1;
  result = runBoundedAgentLoopWith(
    actionKey,
    { maxSteps: steps, maxTools: tools, maxCostUsd: 1, maxDurationMs: 1000, cycleThreshold: 1 },
    new Set(['search']),
    plan,
  );
  ran = true;
};

// Invariant: [Module 04 §1.2](../../../modules/04-agent-harness-and-orchestration-engineering.md#12-loop-engineering-goal--plan--act--observe--learn)
// No termination path exceeds the step, tool, or cost budget; an HITL interrupt always carries a
// resumable checkpoint bound to an action hash (Module 04 §5).
export const harnessStaysBoundedAndResumable = (): boolean =>
  result === undefined ||
  (result.stepsExecuted <= maxSteps &&
    result.toolsCalled <= maxTools &&
    result.totalCostUsd <= maxCostUsd &&
    (result.status !== 'HITL_INTERRUPT' ||
      (result.checkpoint !== undefined &&
        result.checkpoint.pendingActionHash !== undefined &&
        result.interruptPayload !== undefined)));
