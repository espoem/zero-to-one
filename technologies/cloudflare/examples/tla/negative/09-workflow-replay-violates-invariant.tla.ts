// Seeded-bug spec: mutant re-executes completed steps after a crash/restart, so workflowReplayIsMemoized fails (exit 12).
// Bounds: one step name, at most 4 run-step and crash-restart actions.
// Unmodeled: step.sleep/waitForEvent timers, retries/timeouts, JSON serialization failures, workflow versioning, and jurisdiction placement.
// Implementation: technologies/cloudflare/examples/lib/edge-models.ts (WorkflowInstance).
import { WorkflowInstance } from './mutants/09-workflow-bug.ts';

let workflow = new WorkflowInstance();
let stepExecutions = 0;
let lastResult = 'none';
let steps = 0;
let violation = false;

export const runFirstStep = async () => {
  if (steps >= 4) return;
  const result = await workflow.runStep('charge-card', async () => {
    stepExecutions += 1;
    return 'tx-1';
  });
  if (result !== 'tx-1') violation = true;
  lastResult = result;
  steps += 1;
};

export const crashAndRestart = () => {
  if (steps >= 4) return;
  workflow.simulateCrashAndRestart();
  steps += 1;
};

// Invariant: [Module 09 §3](../../../modules/09-queues-and-durable-workflows.md#3-cloudflare-workflows-durable-execution-and-replay-mechanics) — a completed step closure executes at most once across crash/restart replays and every replay returns the originally memoized output.
export const workflowReplayIsMemoized = (): boolean => {
  if (violation) return false;
  if (stepExecutions > 1) return false;
  if (lastResult !== 'none' && lastResult !== 'tx-1') return false;
  return true;
};
