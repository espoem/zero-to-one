export interface Segment {
  readonly start: number;
  /** The first offset after the segment. */
  readonly end: number;
}

type Copy = 'none' | 'running' | 'finished';

interface Tracked extends Segment {
  local: boolean;
  remote: Copy;
}

/** One partition whose closed segments move to remote storage. */
export class TieredLogUnstableCopy {
  private readonly segments: Tracked[] = [];
  private stableEnd = 0;

  /** Closes the active segment, so that it can be copied. */
  roll(records: number): void {
    const start = this.segments.at(-1)?.end ?? 0;
    this.segments.push({ start, end: start + records, local: true, remote: 'none' });
  }

  /** Every record before `offset` is committed and belongs to no open transaction. */
  stable(offset: number): void {
    this.stableEnd = Math.max(this.stableEnd, offset);
  }

  /** Starts the copy of the oldest segment that is not remote yet. */
  startCopy(): Segment | undefined {
    const next = this.segments.find(({ remote }) => remote !== 'finished');
    if (
      next === undefined ||
      next.remote === 'running' /* Seeded bug: the last stable offset is not checked. */
    )
      return undefined;
    next.remote = 'running';
    return next;
  }

  finishCopy(): void {
    const running = this.segments.find(({ remote }) => remote === 'running');
    if (running) running.remote = 'finished';
  }

  /** The local retention time has passed for the oldest local segment. */
  expireLocal(): boolean {
    const oldest = this.segments.find(({ local }) => local);
    if (oldest === undefined || oldest.remote !== 'finished') return false;
    oldest.local = false;
    return true;
  }

  /** Where a consumer gets this offset from. */
  source(offset: number): 'local' | 'remote' | 'nowhere' {
    const segment = this.segments.find(({ start, end }) => start <= offset && offset < end);
    if (segment === undefined) return 'nowhere';
    if (segment.local) return 'local';
    return segment.remote === 'finished' ? 'remote' : 'nowhere';
  }

  get end(): number {
    return this.segments.at(-1)?.end ?? 0;
  }
}
