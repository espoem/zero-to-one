// Seeded bug: identical to ../../../lib/07-fenced-lock.ts except that write() accepts every token.
interface Holder {
  readonly token: number;
  readonly until: number;
}

/** A lock with an expiry time. Every successful request gets a higher token than all before. */
export class FencedLock {
  private holder: Holder | undefined;
  private lastToken = 0;

  acquire(now: number, lifetime: number): number | undefined {
    if (this.holder !== undefined && now < this.holder.until) return undefined;
    this.lastToken += 1;
    this.holder = { token: this.lastToken, until: now + lifetime };
    return this.lastToken;
  }

  /** Only the present holder can release. Returns false for everybody else. */
  release(token: number, now: number): boolean {
    if (this.holder?.token !== token || now >= this.holder.until) return false;
    this.holder = undefined;
    return true;
  }
}

/** Data that remembers the highest token it has seen and refuses lower ones. */
export class FencedResourceBug<V> {
  private highest = 0;
  private current: V | undefined;

  get value(): V | undefined {
    return this.current;
  }

  write(token: number, value: V): boolean {
    this.highest = token;
    this.current = value;
    return true;
  }
}
