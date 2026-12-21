// Seeded-bug spec: mutant violates wtinyLfuBoundedCapacity with a seeded bug, so exit 12 is expected.
// Bounds: capacity 4, keys k1..k5 (one value each), exactly 5 sets then one probe query.
// Unmodeled: capacity >4, sketch reset halving, frequency ordering across segments, and TTL.
// Implementation: architecture/system-design/examples/lib/system-design-models.ts (WTinyLfuCache).
import { WTinyLfuCache } from './mutants/wtinylfu-cache-bug.ts';

const cache = new WTinyLfuCache<string>(4);
const keys: readonly ('k1' | 'k2' | 'k3' | 'k4' | 'k5')[] = ['k1', 'k2', 'k3', 'k4', 'k5'];
let setsDone = 0;
let probed = false;
let observedPresent = 0;
let violation = false;

export const setKey = (key: 'k1' | 'k2' | 'k3' | 'k4' | 'k5') => {
  if (setsDone >= 5) return;
  cache.set(key, 'v1');
  setsDone += 1;
};

export const probe = () => {
  if (setsDone < 5 || probed) return;
  let present = 0;
  for (const key of keys) {
    if (cache.get(key) !== undefined) present += 1;
  }
  observedPresent = present;
  if (present > 4) violation = true;
  probed = true;
};

// Invariant: [Module 05 §2.3](../../../modules/05-caching-strategies-and-invalidation.md#23-w-tinylfu-admission-filter-plus-segmented-lru)
// Window admission plus SLRU eviction bounds the number of resident entries to the capacity 4.
export const wtinyLfuBoundedCapacity = (): boolean => {
  if (violation) return false;
  if (!probed) return true;
  return observedPresent >= 0 && observedPresent <= 4;
};
