// Seeded bug for the TLA-ts invariant check: tryAcquire lets a second thread take a held mutex.
// Copied from ../../../lib/14-concurrency-and-interview.ts; only the marked defect differs.
export class Mutex {
  private owner: string | null = null;

  tryAcquire(thread: string): boolean {
    if (this.owner !== thread) {
      this.owner = thread;
      return true;
    }
    return false;
  }

  release(thread: string): void {
    if (this.owner !== thread) {
      throw new Error(`thread ${thread} does not own the mutex`);
    }
    this.owner = null;
  }

  get heldBy(): string | null {
    return this.owner;
  }
}
