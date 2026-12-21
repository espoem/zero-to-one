// Seeded-bug negative spec: imports a faithful mutant copy from negative/mutants/.
// Bounds: concurrency 1, maxQueue 1, one wave action; scenario in {1, 2} (one waiting task or a
// third task that exceeds the queue), first task outcome in {ok, fail}.
// Unmodeled: real timers, multiple waves, pool.close() during a queued task, and wall-clock timing.
// Implementation: technologies/nodejs/examples/lib/09-task-pool.ts (TaskPool).
import { TaskPool } from './mutants/09-task-pool-bug.ts';

let pool = new TaskPool(1, 1);
let waves = 0;
let active = 0;
let peak = 0;
let completed = 0;
let rejectedFull = 0;
let expectedRejections = 0;
let leakedActive = false;

export const wave = async (outcome: 'ok' | 'fail', scenario: 1 | 2) => {
  if (waves >= 1) return;
  waves += 1;
  expectedRejections = scenario === 2 ? 1 : 0;
  let releaseFirst!: () => void;
  let releaseSecond!: () => void;
  const gateFirst = new Promise<void>((resolve) => {
    releaseFirst = resolve;
  });
  const gateSecond = new Promise<void>((resolve) => {
    releaseSecond = resolve;
  });
  const first = pool.run(async () => {
    active += 1;
    peak = Math.max(peak, active);
    await gateFirst;
    active -= 1;
    if (outcome === 'fail') throw new Error('first task failed');
    return 'first';
  });
  const second = pool.run(async () => {
    active += 1;
    peak = Math.max(peak, active);
    await gateSecond;
    active -= 1;
    return 'second';
  });
  const third =
    scenario === 2
      ? pool
          .run(async () => {
            active += 1;
            peak = Math.max(peak, active);
            active -= 1;
            return 'third';
          })
          .then(
            () => 'accepted',
            () => 'rejected',
          )
      : Promise.resolve('absent');
  releaseFirst();
  await Promise.resolve();
  releaseSecond();
  const results = await Promise.allSettled([first, second]);
  completed += results.filter((r) => r.status === 'fulfilled').length;
  const thirdResult = await third;
  if (thirdResult === 'rejected') rejectedFull += 1;
  if (active !== 0) leakedActive = true;
};

// Invariant: [Module 09 §3.1](../../../modules/09-concurrency-and-scaling.md#31-sizing-and-granularity) — at most one task runs at a time, a task beyond concurrency + maxQueue is rejected as queue full, and every started task releases its slot.
export const taskPoolBoundsConcurrency = (): boolean =>
  !leakedActive &&
  peak <= 1 &&
  active === 0 &&
  rejectedFull === expectedRejections &&
  completed <= 2;
