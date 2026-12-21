// Seeded bug: TaskPool admits one task over its concurrency limit.
/** In-process bounded-concurrency task pool (from the hands-on reference solutions). */
export class TaskPool {
  private running = 0;
  private readonly queue: Array<() => void> = [];
  private readonly concurrency: number;
  private readonly maxQueue: number;
  private closed = false;

  constructor(concurrency: number, maxQueue = 100) {
    this.concurrency = concurrency;
    this.maxQueue = maxQueue;
  }

  async run<T>(fn: () => Promise<T>): Promise<T> {
    if (this.closed) throw new Error('pool closed');
    if (this.running >= this.concurrency && this.queue.length >= this.maxQueue) {
      throw new Error('queue full');
    }
    if (this.running > this.concurrency) {
      await new Promise<void>((resolve) => this.queue.push(resolve));
    }
    if (this.closed) throw new Error('pool closed');
    this.running++;
    try {
      return await fn();
    } finally {
      this.running--;
      const next = this.queue.shift();
      next?.();
    }
  }

  async close(): Promise<void> {
    this.closed = true;
  }
}
