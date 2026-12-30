// Seeded bug: publish appends to the partition instead of replacing it.
/** One step of a pipeline. Its output depends only on the interval and on the output of its upstream tasks. */
export interface PipelineTask {
  name: string;
  upstream: readonly string[];
  run(interval: number, input: readonly string[]): readonly string[];
}

export type Audit = (rows: readonly string[]) => boolean;

export type RunResult = 'published' | 'audit-failed' | 'failed';

/**
 * One table with one partition per data interval. An interval is named by its first day.
 * Readers see published partitions only, and `publish` is the only way to publish.
 */
export class PartitionStore {
  private published: Record<number, readonly string[]> = {};
  private staged: Record<number, readonly string[]> = {};
  private claimed: number[] = [];

  /** False if another run holds the interval. */
  claim(interval: number): boolean {
    if (this.claimed.includes(interval)) return false;
    this.claimed.push(interval);
    return true;
  }

  release(interval: number): void {
    this.claimed = this.claimed.filter((held) => held !== interval);
  }

  /** Replaces the staged output of the interval. No reader sees it. */
  stage(interval: number, rows: readonly string[]): void {
    this.staged[interval] = [...rows];
  }

  /** Audits the staged output and, if it passes, replaces the whole partition in one step. */
  publish(interval: number, audit: Audit): boolean {
    const rows = this.staged[interval];
    if (rows === undefined || !audit(rows)) return false;
    this.published[interval] = [...(this.published[interval] ?? []), ...rows];
    delete this.staged[interval];
    return true;
  }

  read(interval: number): readonly string[] | undefined {
    return this.published[interval];
  }
}

/** The tasks in an order in which each one follows its upstream tasks. */
export function orderTasks(tasks: readonly PipelineTask[]): PipelineTask[] {
  if (new Set(tasks.map((task) => task.name)).size < tasks.length) {
    throw new Error('task names must be unique');
  }
  const ordered: PipelineTask[] = [];
  const placed = new Set<string>();
  let waiting = [...tasks];
  while (waiting.length > 0) {
    const next = waiting.find((task) => task.upstream.every((name) => placed.has(name)));
    if (next === undefined) {
      throw new Error('the task graph has a cycle or an unknown upstream task');
    }
    ordered.push(next);
    placed.add(next.name);
    waiting = waiting.filter((task) => task !== next);
  }
  return ordered;
}

/** The output of the tasks that no other task reads, in the order of their declaration. */
export function computePartition(tasks: readonly PipelineTask[], interval: number): string[] {
  const outputs = new Map<string, readonly string[]>();
  for (const task of orderTasks(tasks)) {
    const input = task.upstream.flatMap((name) => outputs.get(name)!);
    outputs.set(task.name, task.run(interval, input));
  }
  const read = new Set(tasks.flatMap((task) => task.upstream));
  return tasks.filter((task) => !read.has(task.name)).flatMap((task) => outputs.get(task.name)!);
}

/** Computes, stages, audits and publishes. A failed computation is repeated; a failed audit is not. */
export function executeRun(
  store: PartitionStore,
  tasks: readonly PipelineTask[],
  audit: Audit,
  interval: number,
  attempts = 3,
): RunResult {
  if (attempts < 1) throw new Error('at least 1 attempt is needed');
  orderTasks(tasks); // a broken graph is an error of the program, not a failure to retry
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    let rows: string[];
    try {
      rows = computePartition(tasks, interval);
    } catch {
      continue;
    }
    store.stage(interval, rows);
    return store.publish(interval, audit) ? 'published' : 'audit-failed';
  }
  return 'failed';
}

/** Hands out the intervals of [from, to), at most `limit` of them at a time. */
export class Backfill {
  private readonly store: PartitionStore;
  private readonly limit: number;
  private queued: number[];
  private active: number[] = [];

  constructor(store: PartitionStore, from: number, to: number, limit: number, newestFirst = false) {
    if (limit < 1) throw new Error('the concurrency limit must be at least 1');
    this.store = store;
    this.limit = limit;
    this.queued = Array.from({ length: Math.max(0, to - from) }, (_, index) => from + index);
    if (newestFirst) this.queued.reverse();
  }

  running(): readonly number[] {
    return [...this.active];
  }

  /** Claims the next queued interval that no other run holds, or returns null. */
  start(): number | null {
    if (this.active.length >= this.limit) return null;
    const interval = this.queued.find((queued) => this.store.claim(queued));
    if (interval === undefined) return null;
    this.queued = this.queued.filter((queued) => queued !== interval);
    this.active.push(interval);
    return interval;
  }

  finish(interval: number): void {
    if (!this.active.includes(interval)) return;
    this.active = this.active.filter((running) => running !== interval);
    this.store.release(interval);
  }
}

/**
 * Runs a backfill to its end. `pick` chooses which of the running intervals finishes next.
 * An interval that another run holds is skipped: the result has no entry for it.
 * On an error, all running intervals are released and the error is thrown again.
 */
export function runBackfill(
  store: PartitionStore,
  tasks: readonly PipelineTask[],
  audit: Audit,
  backfill: Backfill,
  pick: (running: readonly number[]) => number = (running) => running[0]!,
): Map<number, RunResult> {
  orderTasks(tasks);
  const results = new Map<number, RunResult>();
  try {
    for (;;) {
      while (backfill.start() !== null);
      if (backfill.running().length === 0) return results;
      const interval = pick(backfill.running());
      if (!backfill.running().includes(interval)) {
        throw new Error(`interval ${interval} is not running`);
      }
      results.set(interval, executeRun(store, tasks, audit, interval));
      backfill.finish(interval);
    }
  } catch (error) {
    for (const interval of backfill.running()) backfill.finish(interval);
    throw error;
  }
}
