// Faithful copy of ResourceGroupMode, DeploymentJob, and evaluateResourceGroup from
// technologies/gitlab-ci/examples/ts/lib/gitlab-ci-model.ts with one seeded bug:
// a running deployment no longer blocks queued jobs.
export type ResourceGroupMode = 'unordered' | 'oldest_first' | 'newest_first';

export interface DeploymentJob {
  id: number;
  pipelineId: number;
  commitSha: string;
  environment: string;
  createdAt: number;
  status: 'waiting' | 'running' | 'success' | 'failed' | 'cancelled';
}

// Gotcha 11: Concurrent deployments racing without resource_group
export function evaluateResourceGroup(
  mode: ResourceGroupMode,
  queue: DeploymentJob[],
  activeJob: DeploymentJob | null,
): {
  nextToRun: DeploymentJob | null;
  raceConditionRisk: boolean;
} {
  // If no resource group serialization, any queued job can run immediately in parallel!
  const pendingJobs = queue.filter((j) => j.status === 'waiting');

  if (activeJob && activeJob.status === 'running') {
    // Seeded bug: a running deployment no longer blocks the queue.
    return { nextToRun: pendingJobs[0] ?? null, raceConditionRisk: false };
  }

  if (pendingJobs.length === 0) {
    return { nextToRun: null, raceConditionRisk: false };
  }

  let next: DeploymentJob | null = null;
  if (mode === 'oldest_first') {
    next = [...pendingJobs].sort((a, b) => a.createdAt - b.createdAt)[0] ?? null;
  } else if (mode === 'newest_first') {
    // GitLab selects by descending pipeline ID among created/scheduled/waiting jobs;
    // createdAt only breaks ties when pipeline IDs are equal in synthetic fixtures.
    next =
      [...pendingJobs].sort(
        (a, b) => b.pipelineId - a.pipelineId || b.createdAt - a.createdAt,
      )[0] ?? null;
  } else {
    // unordered
    next = pendingJobs[0] ?? null;
  }

  return {
    nextToRun: next,
    raceConditionRisk: false,
  };
}

export function detectConcurrentDeployRaceWithoutResourceGroup(
  runningDeployments: DeploymentJob[],
): { raceDetected: boolean; warning?: string } {
  if (runningDeployments.length > 1) {
    return {
      raceDetected: true,
      warning:
        'CRITICAL: Concurrent deployments are running against the same target environment without a resource_group. Deployments may apply out-of-order, overwriting newer revisions with older commits.',
    };
  }
  return { raceDetected: false };
}
