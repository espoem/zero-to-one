// Faithful copy of Storage from technologies/redis/examples/ts/lib/coordination.ts
// with one seeded bug: the storage layer ignores its fencing flag and accepts stale tokens.
export class Storage {
  writes: Array<{ owner: string; value: string }> = [];
  private maxToken = 0;
  readonly fencing: boolean;
  constructor(fencing: boolean) {
    this.fencing = fencing;
  }
  write(owner: string, token: number, value: string): boolean {
    // seeded bug: stale token is never rejected
    this.maxToken = Math.max(this.maxToken, token);
    this.writes.push({ owner, value });
    return true;
  }
}
