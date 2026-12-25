// Seeded bug: identical to ../../../lib/03-buckets.ts except that append() does not check whether a bucket is full.
export interface Bucket<T> {
  readonly key: string;
  readonly count: number;
  readonly items: readonly T[];
}

/** Stores a long list as documents with a limited number of items each. */
export class BucketStoreBug<T> {
  private readonly limit: number;
  private buckets: Bucket<T>[] = [];

  constructor(limit: number) {
    this.limit = limit;
  }

  /** The documents of one list, oldest first. */
  bucketsOf(key: string): readonly Bucket<T>[] {
    return this.buckets.filter((bucket) => bucket.key === key);
  }

  /** One update with the filter `{ key, count: { $lt: limit } }` and `upsert: true`. */
  append(key: string, item: T): void {
    const at = this.buckets.findIndex((b) => b.key === key);
    const old = this.buckets[at] ?? { key, count: 0, items: [] };
    const next = { key, count: old.count + 1, items: [...old.items, item] };
    // invariant: count is the number of items, and it is never above the limit
    this.buckets = at === -1 ? [...this.buckets, next] : this.buckets.with(at, next);
  }

  /** The newest items first. Reads only as many documents as it needs. */
  newest(key: string, amount: number): T[] {
    const found: T[] = [];
    for (const bucket of this.bucketsOf(key).toReversed()) {
      if (found.length >= amount) break;
      found.push(...bucket.items.toReversed());
    }
    return found.slice(0, amount);
  }
}
