// Seeded-bug negative spec (expected exit 12).
// Bounds: 3 distinct hash values (1, 2, 3), precision p = 2 (m = 4 registers), precision_threshold = 3, at most 4 transitions keeping exact mode, plus one merge. Unmodeled: >3 distinct values, threshold overflow to HLL estimate, and hash collisions beyond murmur3 over these three literals.
// Implementation: technologies/elasticsearch/examples/lib/aggs.ts (Hll).
import { HllExactCountBug as Hll } from './mutants/07-hll-exact-count-bug.ts';

let left = new Hll(2, 3);
let right = new Hll(2, 3);
let merged = false;
let steps = 0;
let leftA = false;
let leftB = false;
let leftC = false;
let rightA = false;
let rightB = false;
let rightC = false;
let mergedA = false;
let mergedB = false;
let mergedC = false;

const count = (a: boolean, b: boolean, c: boolean) => (a ? 1 : 0) + (b ? 1 : 0) + (c ? 1 : 0);

export const addLeft = (value: 1 | 2 | 3) => {
  if (merged || steps >= 4) return;
  left.addHash(value);
  if (value === 1) leftA = true;
  if (value === 2) leftB = true;
  if (value === 3) leftC = true;
  steps += 1;
};

export const addRight = (value: 1 | 2 | 3) => {
  if (merged || steps >= 4) return;
  right.addHash(value);
  if (value === 1) rightA = true;
  if (value === 2) rightB = true;
  if (value === 3) rightC = true;
  steps += 1;
};

export const mergeSketches = () => {
  if (merged || steps >= 4) return;
  left.merge(right);
  merged = true;
  mergedA = leftA || rightA;
  mergedB = leftB || rightB;
  mergedC = leftC || rightC;
  steps += 1;
};

// Invariant: [Module 07 §4](../../../modules/07-aggregations.md#4-cardinality-hyperloglog)
// Below precision_threshold the sketch keeps exact counts, so its estimate equals the number of distinct added values.
export const exactBelowThreshold = (): boolean => {
  if (merged) return left.estimate() === count(mergedA, mergedB, mergedC);
  return (
    left.estimate() === count(leftA, leftB, leftC) &&
    right.estimate() === count(rightA, rightB, rightC)
  );
};

// Invariant: [Module 07 §4](../../../modules/07-aggregations.md#4-cardinality-hyperloglog)
// Merging two sketches yields the sketch of the union of their distinct values.
export const mergeIsUnion = (): boolean =>
  !merged || left.estimate() === count(mergedA, mergedB, mergedC);
