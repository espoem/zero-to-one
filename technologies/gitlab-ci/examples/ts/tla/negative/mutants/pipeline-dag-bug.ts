// Faithful copy of JobDefinition/NeedDependency and buildPipelineDAG from
// technologies/gitlab-ci/examples/ts/lib/gitlab-ci-model.ts with one seeded bug:
// hasCycle is hard-coded to false, hiding cycles and returning a truncated executionOrder.
export interface NeedDependency {
  job: string;
  artifacts?: boolean;
  optional?: boolean;
}

export interface JobDefinition {
  name: string;
  stage?: string;
  needs?: Array<string | NeedDependency>;
}

export function buildPipelineDAG(jobs: Record<string, JobDefinition>): {
  hasCycle: boolean;
  cycleNodes: string[];
  executionOrder: string[];
} {
  const adj = new Map<string, string[]>();
  const inDegree = new Map<string, number>();

  for (const jobName of Object.keys(jobs)) {
    adj.set(jobName, []);
    inDegree.set(jobName, 0);
  }

  for (const [name, job] of Object.entries(jobs)) {
    if (job.needs) {
      for (const n of job.needs) {
        const depName = typeof n === 'string' ? n : n.job;
        const optional = typeof n === 'string' ? false : n.optional === true;
        if (!adj.has(depName)) {
          if (optional) {
            continue;
          }
          throw new Error(
            `Job '${name}' needs '${depName}', which is missing or pruned by rules: pipeline creation fails unless the need is declared optional.`,
          );
        }
        adj.get(depName)?.push(name);
        inDegree.set(name, (inDegree.get(name) ?? 0) + 1);
      }
    }
  }

  const queue: string[] = [];
  for (const [node, deg] of inDegree.entries()) {
    if (deg === 0) queue.push(node);
  }

  const executionOrder: string[] = [];
  while (queue.length > 0) {
    const curr = queue.shift()!;
    executionOrder.push(curr);
    for (const neighbor of adj.get(curr) ?? []) {
      const newDeg = (inDegree.get(neighbor) ?? 1) - 1;
      inDegree.set(neighbor, newDeg);
      if (newDeg === 0) {
        queue.push(neighbor);
      }
    }
  }

  // Seeded bug: cycle detection always reports false.
  const hasCycle = false;
  const cycleNodes: string[] = [];

  return {
    hasCycle,
    cycleNodes,
    executionOrder,
  };
}
