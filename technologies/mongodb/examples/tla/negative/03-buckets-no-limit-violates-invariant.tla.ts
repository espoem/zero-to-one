// Seeded-bug spec: the mutant differs in that append() does not check whether a bucket is full (exit 12).
// Bounds: two lists, at most five items in all, two items in each bucket. Unmodeled: two upserts at the same moment, which need a unique index, and the removal of items.
// Implementation: technologies/mongodb/examples/lib/03-buckets.ts (BucketStore).
import { BucketStoreBug as BucketStore } from './mutants/03-buckets-no-limit.ts';

type Key = 'a' | 'b';

let store = new BucketStore<number>(2);
let added = 0;

export const append = (key: Key) => {
  if (added === 5) return;
  added += 1;
  store.append(key, added);
};

const all = () => [...store.bucketsOf('a'), ...store.bucketsOf('b')];

// Invariant: [Module 03 §4](../../../modules/03-data-modeling.md#4-lists-that-grow) — no document grows above its limit.
export const noBucketAboveLimit = (): boolean => all().every((bucket) => bucket.items.length <= 2);

// Invariant: [Module 03 §4](../../../modules/03-data-modeling.md#4-lists-that-grow) — the counter of a bucket is the number of its items.
export const counterIsTrue = (): boolean =>
  all().every((bucket) => bucket.count === bucket.items.length);
