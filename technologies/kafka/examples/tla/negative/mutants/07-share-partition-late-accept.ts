// Seeded bug: identical to ../../../lib/07-share-partition.ts except that any member can acknowledge a locked record.
type State = 'available' | 'acquired' | 'acknowledged' | 'archived';

interface Delivery {
  state: State;
  count: number;
  owner: string | null;
  lockedUntil: number;
}

export interface Delivered {
  readonly offset: number;
  readonly deliveryCount: number;
}

/** What one share group knows about the records of one partition. */
export class SharePartitionLateAccept {
  readonly records: Delivery[] = [];
  private readonly deliveryLimit: number;
  private readonly lockDuration: number;
  private readonly maxLocks: number;

  constructor(deliveryLimit = 5, lockDuration = 30_000, maxLocks = 2000) {
    this.deliveryLimit = deliveryLimit;
    this.lockDuration = lockDuration;
    this.maxLocks = maxLocks;
  }

  append(): void {
    this.records.push({ state: 'available', count: 0, owner: null, lockedUntil: 0 });
  }

  /** Every record before this offset is finished. */
  get startOffset(): number {
    const first = this.records.findIndex(
      ({ state }) => state === 'available' || state === 'acquired',
    );
    return first === -1 ? this.records.length : first;
  }

  /** Locks up to `max` available records for one member. */
  acquire(member: string, max: number, now: number): Delivered[] {
    this.releaseExpired(now);
    const locked = this.records.filter(({ state }) => state === 'acquired').length;
    const room = Math.min(max, this.maxLocks - locked);
    const delivered: Delivered[] = [];
    for (let offset = this.startOffset; offset < this.records.length; offset += 1) {
      if (delivered.length >= room) break;
      const record = this.records[offset]!;
      if (record.state !== 'available') continue;
      record.state = 'acquired';
      record.count += 1;
      record.owner = member;
      record.lockedUntil = now + this.lockDuration;
      delivered.push({ offset, deliveryCount: record.count });
    }
    return delivered;
  }

  /** Returns false if the member no longer holds the lock. */
  acknowledge(
    member: string,
    offset: number,
    type: 'accept' | 'release' | 'reject' | 'renew',
    now: number,
  ): boolean {
    this.releaseExpired(now);
    const record = this.records[offset];
    if (/* Seeded bug: the owner is not checked. */ record?.state !== 'acquired') return false;
    if (type === 'renew') record.lockedUntil = now + this.lockDuration;
    else if (type === 'accept') record.state = 'acknowledged';
    else if (type === 'reject') record.state = 'archived';
    else this.release(record);
    return true;
  }

  private releaseExpired(now: number): void {
    for (const record of this.records) {
      if (record.state === 'acquired' && record.lockedUntil <= now) this.release(record);
    }
  }

  private release(record: Delivery): void {
    record.owner = null;
    record.state = record.count >= this.deliveryLimit ? 'archived' : 'available';
  }
}
