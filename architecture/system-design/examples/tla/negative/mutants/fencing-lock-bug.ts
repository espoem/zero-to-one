// Faithful copy of Clock/FakeClock, DistributedLockWithFencing, StaleFencingTokenError, and FencedStorage
// from architecture/system-design/examples/lib/system-design-models.ts with one seeded bug:
// fencedWrite skips the stale fencing token rejection.
export interface Clock {
  now(): number;
}

export class FakeClock implements Clock {
  private currentMs: number;

  constructor(initialMs = 0) {
    this.currentMs = initialMs;
  }

  now(): number {
    return this.currentMs;
  }

  advance(deltaMs: number): number {
    this.currentMs += deltaMs;
    return this.currentMs;
  }

  set(ms: number): void {
    this.currentMs = ms;
  }
}

export class StaleFencingTokenError extends Error {
  constructor(token: number, highestSeen: number) {
    super(`Rejected stale fencing token ${token} < highest seen ${highestSeen}`);
    this.name = 'StaleFencingTokenError';
  }
}

export class DistributedLockWithFencing {
  private readonly clock: Clock;
  private holder: string | undefined;
  private expiresAt = 0;
  private nextToken = 0;

  constructor(clock: Clock) {
    this.clock = clock;
  }

  acquire(
    clientId: string,
    ttlMs: number,
  ): { acquired: true; token: number } | { acquired: false } {
    const now = this.clock.now();
    if (this.holder !== undefined && now < this.expiresAt) {
      return { acquired: false };
    }
    this.holder = clientId;
    this.expiresAt = now + ttlMs;
    this.nextToken += 1;
    return { acquired: true, token: this.nextToken };
  }
}

export class FencedStorage<V> {
  private readonly data = new Map<string, V>();
  private readonly highestToken = new Map<string, number>();

  unfencedWrite(key: string, value: V): void {
    this.data.set(key, value);
  }

  fencedWrite(key: string, value: V, token: number): void {
    // Seeded bug: accepts stale tokens below highestToken.
    this.highestToken.set(key, token);
    this.data.set(key, value);
  }

  read(key: string): V | undefined {
    return this.data.get(key);
  }
}
