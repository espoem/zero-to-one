// Seeded-bug spec: a running deployment no longer blocks the queue, so resourceGroupSerializes must fail (exit 12).
// Bounds: at most 2 waiting jobs and 1 running job, modes unordered|oldest_first|newest_first, at most 4 admitted/probed/completed transitions.
// Unmodeled: real GitLab scheduler persistence, process_mode defaults on the server, cross-pipeline race timing, job cancellation/retry, and environments beyond resource_group serialization.
// Implementation: technologies/gitlab-ci/examples/ts/lib/gitlab-ci-model.ts (evaluateResourceGroup).
import {
  evaluateResourceGroup,
  type DeploymentJob,
  type ResourceGroupMode,
} from './mutants/resource-group-bug.ts';

let active: 0 | 1 | 2 = 0;
let waiting: 0 | 1 | 2 = 2;
let steps = 0;
let probes = 0;
let violation = false;

const makeJob = (
  id: 1 | 2,
  pipelineId: 10 | 20,
  createdAt: 1 | 2,
  status: 'waiting' | 'running',
): DeploymentJob => ({
  id,
  pipelineId,
  commitSha: id === 1 ? 'commit-one' : 'commit-two',
  environment: 'production',
  createdAt,
  status,
});

const waitingJobs = (): DeploymentJob[] => {
  if (waiting === 2) return [makeJob(1, 10, 1, 'waiting'), makeJob(2, 20, 2, 'waiting')];
  if (waiting === 1) return [makeJob(2, 20, 2, 'waiting')];
  return [];
};

export const admit = (mode: ResourceGroupMode) => {
  if (active !== 0 || waiting === 0 || steps >= 4) return;
  const decision = evaluateResourceGroup(mode, waitingJobs(), null);
  if (decision.raceConditionRisk) violation = true;
  if (decision.nextToRun === null) {
    violation = true;
    return;
  }
  const expectedId = waiting === 1 ? 2 : mode === 'newest_first' ? 2 : 1;
  if (decision.nextToRun.id !== expectedId) violation = true;
  active = decision.nextToRun.id === 1 ? 1 : 2;
  waiting = waiting === 2 ? 1 : 0;
  steps += 1;
};

export const probeWhileActive = (mode: ResourceGroupMode) => {
  if (active === 0 || steps >= 4) return;
  const activeJob = active === 1 ? makeJob(1, 10, 1, 'running') : makeJob(2, 20, 2, 'running');
  const decision = evaluateResourceGroup(mode, waitingJobs(), activeJob);
  if (decision.nextToRun !== null || decision.raceConditionRisk) violation = true;
  probes += 1;
  steps += 1;
};

export const complete = () => {
  if (active === 0 || steps >= 4) return;
  active = 0;
  steps += 1;
};

// Invariant: [Module 07 §2](../../../../modules/07-deployments-environments-and-gitops-handoff.md#2-resource-groups-and-concurrency-serialization)
// A running deployment blocks every queued job in every mode, an idle queue admits the
// mode-correct job, and no decision reports a race risk.
export const resourceGroupSerializes = (): boolean => {
  if (violation) return false;
  if (probes < 0) return false;
  if (active !== 0 && waiting > 1) return false;
  if (active === 0 && waiting < 0) return false;
  return active === 0 || active === 1 || active === 2;
};
