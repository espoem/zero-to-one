// Seeded-bug spec: the mutant differs in that put() keeps the old entries of a changed document (exit 12).
// Bounds: two documents, two values, each document can be written, changed and deleted in any order. Unmodeled: index builds during writes, compound keys, arrays and texts. Cities are numbers here, because the comparison of texts uses Buffer.
// Implementation: technologies/mongodb/examples/lib/04-compound-index.ts (CompoundIndex).
import { CompoundIndexBug as CompoundIndex } from './mutants/04-compound-index-old-key.ts';

type Id = 0 | 1;
type City = 1 | 2;

let index = new CompoundIndex([{ path: 'city', direction: 1 }], true);
let documents: (number | null)[] = [null, null];

export const write = (id: Id, city: City) => {
  try {
    index.put(id, { city });
  } catch {
    return; // the unique index refuses the value, and the document stays as it is
  }
  documents[id] = city;
};

export const remove = (id: Id) => {
  index.remove(id);
  documents[id] = null;
};

const idsOf = (city: City): string => index.scan([{ low: city, high: city }]).ids.join();
const expected = (city: City): string => [0, 1].filter((id) => documents[id] === city).join();

// Invariant: [Module 04 §1](../../../modules/04-indexes.md#1-what-an-index-is) — a search through the index finds exactly the documents that have the value.
export const indexMatchesDocuments = (): boolean =>
  idsOf(1) === expected(1) && idsOf(2) === expected(2);

// Invariant: [Module 04 §6](../../../modules/04-indexes.md#6-rules-and-special-indexes) — two documents never have the same value of a unique index.
export const valuesAreUnique = (): boolean =>
  documents[0] === null || documents[0] !== documents[1];
