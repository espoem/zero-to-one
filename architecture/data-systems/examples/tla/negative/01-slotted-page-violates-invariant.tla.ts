// Seeded-bug negative spec: omitting slot tombstone zeroing breaks liveCount consistency (expected exit 12).
// Bounds: 3 fixed tuple payloads (lengths 1, 2, 3), at most 4 operations (insert, delete, compact). Unmodeled: 8KB byte-level payload equality across arbitrary byte arrays, page checksums, and concurrent page latches.
// Implementation: architecture/data-systems/examples/lib/01-slotted-page.ts (SlottedPage).
import { SlottedPage } from './mutants/01-slotted-page.ts';

let page = new SlottedPage();
let insertedSlots = 0;
let liveCount = 0;
let steps = 0;

export const insertTuple = (len: 1 | 2 | 3) => {
  if (steps >= 4) return;
  const payload = new Uint8Array(len).fill(len);
  const slot = page.insert(payload);
  if (slot !== null) {
    insertedSlots += 1;
    liveCount += 1;
    steps += 1;
  }
};

export const deleteSlot = (slot: 0 | 1 | 2) => {
  if (steps >= 4) return;
  if (page.delete(slot)) {
    liveCount -= 1;
    steps += 1;
  }
};

export const compactPage = () => {
  if (steps >= 4) return;
  page.compact();
  steps += 1;
};

// Invariant: [Module 02 §1](../../../modules/02-storage-engines-b-trees-and-lsm.md#mechanical-layout-of-a-slotted-page) — lowerOffset never crosses upperOffset, itemCount matches monotonic slot insertions, and live tuple reads match liveCount.
export const slottedPageLayoutValid = (): boolean => {
  if (page.lowerOffset > page.upperOffset) return false;
  if (page.freeSpace !== page.upperOffset - page.lowerOffset) return false;
  if (page.itemCount !== insertedSlots) return false;
  let observed = 0;
  for (let i = 0; i < page.itemCount; i++) {
    if (page.get(i) !== null) observed += 1;
  }
  return observed === liveCount;
};
