export type Result = 'success' | 'failure' | 'skipped' | 'cancelled';
/** The status function in the `if` of a job. Without one, GitHub adds `success()`. */
export type Condition = 'success' | 'failure' | 'always' | 'never';

export interface JobSpec {
  readonly needs?: readonly string[];
  readonly if?: Condition;
  /** The result when the job runs. With the results of `needs`, a gate can decide by itself. */
  readonly ends?: Result | ((needs: readonly Result[]) => Result);
}

/** The result of each job. Jobs stand in the map after the jobs that they need. */
export function runJobs(jobs: Readonly<Record<string, JobSpec>>): Record<string, Result> {
  const results: Record<string, Result> = {};
  const ancestors = (name: string): string[] =>
    (jobs[name]!.needs ?? []).flatMap((parent) => [parent, ...ancestors(parent)]);

  for (const [name, job] of Object.entries(jobs)) {
    const before = ancestors(name).map((parent) => results[parent]!);
    const runs = {
      success: before.every((result) => result === 'success'),
      failure: before.includes('failure'),
      always: true,
      never: false,
    }[job.if ?? 'success'];
    const ends = job.ends ?? 'success';
    const direct = (job.needs ?? []).map((parent) => results[parent]!);
    const result = typeof ends === 'function' ? ends(direct) : ends;
    results[name] = runs ? result : 'skipped';
  }
  return results;
}
