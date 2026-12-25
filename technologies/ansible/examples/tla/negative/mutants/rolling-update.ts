// Seeded bug: a failure is compared with the number of all hosts and not with the size of the batch.
/** The size of a batch: a number of hosts or a share of all hosts, such as `'25%'`. */
export type Serial = number | `${number}%`;

/**
 * Splits hosts into batches the way `serial` does. The last size repeats until no host is left.
 * A share is rounded down, but a batch has at least one host.
 */
export function rollingBatches(hosts: readonly string[], sizes: readonly Serial[]): string[][] {
  const batches: string[][] = [];
  let start = 0;
  while (start < hosts.length) {
    const serial = sizes[Math.min(batches.length, sizes.length - 1)] ?? hosts.length;
    const size =
      typeof serial === 'number'
        ? serial
        : Math.floor((Number.parseInt(serial, 10) * hosts.length) / 100) || 1;
    const end = size > 0 ? start + size : hosts.length;
    batches.push(hosts.slice(start, end));
    start = end;
  }
  return batches;
}

/** A batch stops the update when more than the allowed share failed, or when all of it failed. */
export function batchStops(failed: number, size: number, maxFailPercentage: number): boolean {
  return failed === size || failed * 100 > maxFailPercentage * size;
}

/** The state of one rolling update. Within a batch, all hosts are updated before any is checked. */
export class RollingUpdate {
  readonly updated: string[] = [];
  readonly failed: string[] = [];
  stopped = false;
  private readonly batches: string[][];
  private readonly maxFailPercentage: number;
  private position = 0;
  private checked = 0;

  constructor(batches: string[][], maxFailPercentage: number) {
    this.batches = batches;
    this.maxFailPercentage = maxFailPercentage;
  }

  get batch(): readonly string[] {
    return this.batches[this.position] ?? [];
  }

  /** Changes all hosts of the current batch. */
  updateBatch(): void {
    if (this.stopped || this.updated.includes(this.batch[0] ?? '')) return;
    this.updated.push(...this.batch);
  }

  /** Checks the next host of the batch. The last check decides about the next batch. */
  checkNext(healthy: boolean): void {
    const host = this.batch[this.checked];
    if (this.stopped || host === undefined || !this.updated.includes(host)) return;
    if (!healthy) this.failed.push(host);
    this.checked += 1;
    if (this.checked === this.batch.length) this.finishBatch();
  }

  private finishBatch(): void {
    const failed = this.batch.filter((host) => this.failed.includes(host)).length;
    if (batchStops(failed, this.batches.flat().length, this.maxFailPercentage)) {
      this.stopped = true;
      return;
    }
    this.position += 1;
    this.checked = 0;
  }
}
