// Faithful copy of GroupOptions, ConcurrencyGroup from technologies/github-actions/examples/lib/concurrency-group.ts
// with one seeded bug: the end of a run does not start the waiting one.
export interface GroupOptions {
  /** `single` keeps one waiting run, `max` keeps up to `limit`. */
  readonly queue: 'single' | 'max';
  readonly cancelInProgress: boolean;
  /** GitHub allows 100 waiting runs with `queue: max`. */
  readonly limit?: number;
}

export class ConcurrencyGroup {
  running: number | undefined;
  readonly pending: number[] = [];
  readonly finished: number[] = [];
  readonly cancelled: number[] = [];
  private stopping = false;
  private readonly options: GroupOptions;

  constructor(options: GroupOptions) {
    if (options.queue === 'max' && options.cancelInProgress) {
      throw new Error('queue: max and cancel-in-progress: true exclude each other');
    }
    this.options = options;
  }

  arrive(run: number): void {
    if (this.running === undefined) {
      this.running = run;
      return;
    }
    if (this.options.queue === 'max') {
      const full = this.pending.length >= (this.options.limit ?? 100);
      (full ? this.cancelled : this.pending).push(run);
      return;
    }
    this.cancelled.push(...this.pending.splice(0));
    this.pending.push(run);
    if (this.options.cancelInProgress) this.stopping = true;
  }

  /** The running run ends, and only then does the next one start. */
  leave(): void {
    if (this.running === undefined) return;
    (this.stopping ? this.cancelled : this.finished).push(this.running);
    this.stopping = false;
    this.running = undefined;
  }
}
