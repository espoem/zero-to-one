// Seeded bug: identical to ../../../lib/05-plan-cache.ts except that the first plan of a shape is active at once.
export interface Entry {
  readonly plan: string;
  /** The number of steps that the plan is expected to need. */
  readonly works: number;
  readonly active: boolean;
}

export interface Run {
  readonly plan: string;
  readonly how: 'planned' | 'cached' | 'replanned';
  /** All steps of this query, also those of plans that were stopped. */
  readonly steps: number;
}

/** The steps that each possible plan needs with the present values of a query. */
export type Works = Readonly<Record<string, number>>;

/** Remembers one plan for each query shape. */
export class PlanCacheBug {
  private readonly ratio: number;
  private readonly entries: Record<string, Entry> = {};

  /** A cached plan is given up after `ratio` times the expected steps. */
  constructor(ratio = 10) {
    this.ratio = ratio;
  }

  entry(shape: string): Entry | undefined {
    return this.entries[shape];
  }

  /** Creating or dropping an index and a restart empty the cache. */
  clear(shape: string): void {
    delete this.entries[shape];
  }

  run(shape: string, works: Works): Run {
    const old = this.entries[shape];
    if (old?.active !== true) return this.plan(shape, works, 0);
    const limit = this.ratio * old.works;
    const needed = works[old.plan]!;
    if (needed <= limit) return { plan: old.plan, how: 'cached', steps: needed };
    this.entries[shape] = { ...old, active: false };
    return this.plan(shape, works, limit);
  }

  /** All plans run side by side, one step each, until the first one is done. */
  private plan(shape: string, works: Works, wasted: number): Run {
    const plans = Object.keys(works);
    const plan = plans.reduce((best, other) => (works[other]! < works[best]! ? other : best));
    const needed = works[plan]!;
    this.remember(shape, plan, needed);
    const steps = wasted + plans.length * needed;
    return { plan, how: wasted > 0 ? 'replanned' : 'planned', steps };
  }

  private remember(shape: string, plan: string, works: number): void {
    const old = this.entries[shape];
    // invariant: an active plan has needed no more steps than an earlier query allowed
    if (old === undefined) this.entries[shape] = { plan, works, active: true };
    else if (works <= old.works) this.entries[shape] = { plan, works, active: true };
    else this.entries[shape] = { plan: old.plan, works: old.works * 2, active: false };
  }
}
