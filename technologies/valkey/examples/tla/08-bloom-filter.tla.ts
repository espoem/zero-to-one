// Bounds: a filter of 8 bits with 2 hashes, three items. Unmodeled: other sizes, growing filters, and the rate of false answers.
// Implementation: technologies/valkey/examples/lib/08-bloom-filter.ts (BloomFilter).
import { BloomFilter } from '../lib/08-bloom-filter.ts';

type Item = 'x' | 'y' | 'z';

let filter = new BloomFilter(8, 2);
let added: Item[] = [];

export const add = (item: Item) => {
  if (added.includes(item)) return;
  filter.add(item);
  added = [...added, item];
};

// Invariant: [Module 08 §2](../../modules/08-json-bloom-filters-and-search.md#2-bloom-filters) — an item that was added is always found.
export const noAddedItemIsMissing = (): boolean => added.every((item) => filter.mayContain(item));
