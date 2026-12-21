// Seeded-bug spec: mutant violates feedKeysetOrdered with a seeded bug, so exit 12 is expected.
// Bounds: rows from {p1,p2,p3} with createdAt 0|1|2, at most 2 inserts then one keyset query.
// Unmodeled: offset pagination under concurrent inserts, duplicate ids, ties with ids >3, and cursor tampering.
// Implementation: architecture/system-design/examples/lib/system-design-models.ts (InMemoryFeedTable).
import { InMemoryFeedTable } from './mutants/inmemory-feed-table-bug.ts';

const table = new InMemoryFeedTable();
let inserts = 0;
let insertedP1 = false;
let insertedP2 = false;
let insertedP3 = false;
let queried = false;
let lastCount = 0;
let violation = false;
const idByKey: Record<'p1' | 'p2' | 'p3', number> = { p1: 1, p2: 2, p3: 3 };

export const insert = (id: 'p1' | 'p2' | 'p3', createdAt: 0 | 1 | 2) => {
  if (inserts >= 2) return;
  if (id === 'p1' && insertedP1) return;
  if (id === 'p2' && insertedP2) return;
  if (id === 'p3' && insertedP3) return;
  if (id === 'p1') insertedP1 = true;
  if (id === 'p2') insertedP2 = true;
  if (id === 'p3') insertedP3 = true;
  table.insert({ id: idByKey[id], createdAt, payload: id });
  inserts += 1;
};

export const query = () => {
  if (inserts < 2 || queried) return;
  const page = table.queryKeyset(2);
  lastCount = page.items.length;
  if (page.items.length >= 2) {
    const first = page.items[0]!;
    const second = page.items[1]!;
    const descending =
      first.createdAt > second.createdAt ||
      (first.createdAt === second.createdAt && first.id > second.id);
    if (!descending) violation = true;
  }
  queried = true;
};

// Invariant: [Module 04 §2.2](../../../modules/04-api-design-data-modeling-and-id-generation.md#22-keyset--cursor-pagination)
// Keyset pagination returns rows in strict (createdAt DESC, id DESC) order and never more than limit rows.
export const feedKeysetOrdered = (): boolean => {
  if (violation) return false;
  if (!queried) return true;
  return lastCount >= 0 && lastCount <= 2;
};
