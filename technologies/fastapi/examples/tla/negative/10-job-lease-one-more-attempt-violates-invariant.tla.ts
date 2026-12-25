// Seeded-bug spec: the mutant differs in that it allows one attempt too many (exit 12).
// Bounds: one job; two workers; time 0 to 3; a lease of one time unit; at most two attempts. Unmodeled: the content of the work, clocks that differ (the database has the only clock).
// Implementation: technologies/fastapi/examples/lib/10-job-lease.ts (claim, finish, postpone).
import {
  claim,
  finish,
  newJob,
  postpone,
  type Job,
} from './mutants/10-job-lease-one-more-attempt.ts';

interface Worker {
  readonly attempt: number;
  readonly until: number;
}

const idle: Worker = { attempt: 0, until: 0 };

let now = 0;
let job: Job = newJob(0);
let workers: Record<'a' | 'b', Worker> = { a: idle, b: idle };
/** The attempt whose result was stored, and the newest attempt at that moment. */
let stored: { by: number; newest: number }[] = [];

export const tick = () => {
  if (now < 3) now += 1;
};

export const take = (name: 'a' | 'b') => {
  if (workers[name].attempt > 0) return;
  const next = claim(job, now, 1, 2);
  if (!next) return;
  job = next;
  if (next.state === 'open')
    workers = { ...workers, [name]: { attempt: next.attempt, until: next.freeAt } };
};

/** The worker stores its result. It may be late, because its process was paused. */
export const complete = (name: 'a' | 'b') => {
  const { attempt } = workers[name];
  if (attempt === 0) return;
  const next = finish(job, attempt);
  if (next) {
    stored = [...stored, { by: attempt, newest: job.attempt }];
    job = next;
  }
  workers = { ...workers, [name]: idle };
};

export const needMoreTime = (name: 'a' | 'b') => {
  const { attempt } = workers[name];
  if (attempt === 0) return;
  const next = postpone(job, attempt, now + 1);
  if (next) job = next;
  workers = { ...workers, [name]: next ? { attempt, until: next.freeAt } : idle };
};

export const giveBack = (name: 'a' | 'b') => {
  const { attempt } = workers[name];
  if (attempt === 0) return;
  job = postpone(job, attempt, now) ?? job;
  workers = { ...workers, [name]: idle };
};

export const crash = (name: 'a' | 'b') => {
  if (workers[name].attempt > 0) workers = { ...workers, [name]: idle };
};

// Invariant: [Module 10 §4](../../../modules/10-background-work-and-jobs.md#4-a-lease-for-each-job) — at most one result is stored, and it comes from the newest attempt.
export const newestResultOnly = (): boolean =>
  stored.length <= 1 && stored.every(({ by, newest }) => by === newest);

// Invariant: [Module 10 §4](../../../modules/10-background-work-and-jobs.md#4-a-lease-for-each-job) — two workers never have a valid lease at the same time.
export const oneLease = (): boolean => !(workers.a.until > now && workers.b.until > now);

// Invariant: [Module 10 §4](../../../modules/10-background-work-and-jobs.md#4-a-lease-for-each-job) — a job that breaks its workers is not tried forever.
export const limitedAttempts = (): boolean => job.attempt <= 2;
