import { type Document, ObjectId, type Value } from './01-bson-format.ts';

/** The place of a type in the order of MongoDB. All numbers share one place. */
export function typeRank(value: Value): number {
  if (value === null) return 1;
  if (typeof value === 'number' || typeof value === 'bigint') return 2;
  if (typeof value === 'string') return 3;
  if (typeof value === 'boolean') return 8;
  if (value instanceof ObjectId) return 7;
  if (value instanceof Date) return 9;
  return Array.isArray(value) ? 5 : 4;
}

function compareNumbers(a: number | bigint, b: number | bigint): number {
  // NaN is equal to itself and lower than every other number.
  const aIsNaN = Number.isNaN(a);
  const bIsNaN = Number.isNaN(b);
  if (aIsNaN || bIsNaN) return Number(bIsNaN) - Number(aIsNaN);
  if (a < b) return -1;
  return a > b ? 1 : 0;
}

function compareLists(a: Value[], b: Value[]): number {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    // invariant: the first i items of both lists are equal
    const order = compareValues(a[i]!, b[i]!);
    if (order !== 0) return order;
  }
  return Math.sign(a.length - b.length);
}

function compareDocuments(a: Document, b: Document): number {
  const left = Object.entries(a);
  const right = Object.entries(b);
  for (let i = 0; i < Math.min(left.length, right.length); i++) {
    const [aName, aValue] = left[i]!;
    const [bName, bValue] = right[i]!;
    // invariant: the first i fields of both documents are equal, in the same order
    const order =
      Math.sign(typeRank(aValue) - typeRank(bValue)) ||
      Buffer.compare(Buffer.from(aName), Buffer.from(bName)) ||
      compareValues(aValue, bValue);
    if (order !== 0) return order;
  }
  return Math.sign(left.length - right.length);
}

/** Returns -1, 0 or 1. Values of different types are ordered by their type. */
export function compareValues(a: Value, b: Value): number {
  const byType = Math.sign(typeRank(a) - typeRank(b));
  if (byType !== 0 || a === null || b === null) return byType;
  if (typeof a === 'string') return Buffer.compare(Buffer.from(a), Buffer.from(b as string));
  if (typeof a === 'number' || typeof a === 'bigint') return compareNumbers(a, b as number);
  if (typeof a === 'boolean') return Number(a) - Number(b);
  if (a instanceof Date) return Math.sign(a.getTime() - (b as Date).getTime());
  if (a instanceof ObjectId)
    return Buffer.compare(Buffer.from(a.hex), Buffer.from((b as ObjectId).hex));
  if (Array.isArray(a)) return compareLists(a, b as Value[]);
  return compareDocuments(a, b as Document);
}

/** The query `{ field: { $lt: bound } }`: only values of the same type as the bound can match. */
export function isLessThan(value: Value, bound: Value): boolean {
  if (Array.isArray(value) && !Array.isArray(bound)) return value.some((v) => isLessThan(v, bound));
  return typeRank(value) === typeRank(bound) && compareValues(value, bound) < 0;
}
