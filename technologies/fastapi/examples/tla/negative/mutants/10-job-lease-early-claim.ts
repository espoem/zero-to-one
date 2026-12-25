// Seeded bug: identical to ../../../lib/10-job-lease.ts except that it takes a job one time unit too early.
/** A job in a queue. Nobody may take an open job before `freeAt`. */
export interface Job {
  readonly state: 'open' | 'done' | 'failed';
  /** How often a worker has taken the job. It is also the pass for the newest worker. */
  readonly attempt: number;
  readonly freeAt: number;
}

export const newJob = (now: number): Job => ({ state: 'open', attempt: 0, freeAt: now });

/** A worker takes the job until `now + lease`. After the last attempt, the job has failed. */
export function claim(job: Job, now: number, lease: number, attempts: number): Job | undefined {
  if (job.state !== 'open' || now < job.freeAt - 1) return undefined;
  if (job.attempt >= attempts) return { ...job, state: 'failed' };
  return { ...job, attempt: job.attempt + 1, freeAt: now + lease };
}

/** The worker of this attempt is ready. `undefined` means that somebody else has the job now. */
export function finish(job: Job, attempt: number): Job | undefined {
  if (job.state !== 'open' || job.attempt !== attempt) return undefined;
  return { ...job, state: 'done' };
}

/** The worker needs more time, or it gives the job back and wants a pause before the next try. */
export function postpone(job: Job, attempt: number, until: number): Job | undefined {
  if (job.state !== 'open' || job.attempt !== attempt) return undefined;
  return { ...job, freeAt: until };
}
