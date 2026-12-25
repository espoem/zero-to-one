// Seeded-bug negative spec: a lock alone lets a waiting older build deploy after a newer one (expected exit 12).
// Bounds: three builds, one environment, each deployment succeeds or fails, at most 6 steps. Unmodeled: several environments, a build that is stopped by hand, a restart of the controller, and a deployment that changes something before it fails.
// Implementation: technologies/jenkins/examples/lib/deploy-gate.ts (DeployGate).
import { DeployGate } from './mutants/deploy-gate.ts';

const gate = new DeployGate();
let steps = 0;

export const enter = (build: 1 | 2 | 3) => {
  if (steps >= 6) return;
  gate.enter(build);
  steps += 1;
};

export const leave = (build: 1 | 2 | 3, success: boolean) => {
  if (steps >= 6) return;
  gate.leave(build, success);
  steps += 1;
};

// Invariant: [Module 09 §3](../../../modules/09-safe-deployments.md#3-lock-and-milestone) — a build never deploys after a newer one.
export const deploymentsOnlyGoForward = (): boolean =>
  gate.deployed.every((build, index) => index === 0 || build > (gate.deployed[index - 1] ?? 0));
