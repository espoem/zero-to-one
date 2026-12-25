export interface WindowCount {
  readonly key: string;
  readonly start: number;
  readonly count: number;
}

/** Counts records per key and time window, and closes a window when enough time has passed. */
export class WindowedCount {
  private readonly size: number;
  private readonly grace: number;
  private readonly open = new Map<number, Map<string, number>>();
  private streamTime = 0;

  constructor(size: number, grace: number) {
    this.size = size;
    this.grace = grace;
  }

  /** Counts one record. Returns the new count, or undefined if its window is already closed. */
  add(key: string, timestamp: number): WindowCount | undefined {
    this.streamTime = Math.max(this.streamTime, timestamp);
    const start = timestamp - (timestamp % this.size);
    if (this.isClosed(start)) return undefined;
    const counts = this.open.get(start) ?? new Map<string, number>();
    const count = (counts.get(key) ?? 0) + 1;
    this.open.set(start, counts.set(key, count));
    return { key, start, count };
  }

  /** Removes the closed windows and returns their final counts, oldest window first. */
  takeClosed(): WindowCount[] {
    const starts = [...this.open.keys()].filter((start) => this.isClosed(start));
    return starts
      .sort((a, b) => a - b)
      .flatMap((start) => {
        const counts = this.open.get(start) ?? new Map<string, number>();
        this.open.delete(start);
        return [...counts].map(([key, count]) => ({ key, start, count }));
      });
  }

  private isClosed(start: number): boolean {
    return start + this.size + this.grace <= this.streamTime;
  }
}
