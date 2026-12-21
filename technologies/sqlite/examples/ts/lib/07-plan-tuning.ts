// Composite-index access path calculation (Module 07 §4.2, https://www.sqlite.org/optoverview.html).
export interface AccessPath {
  equalityPrefix: string[];
  rangeColumn: string | null;
}

/**
 * Given an index on `(c1, c2, ..., cn)`, equality predicates and at most one range predicate,
 * return the longest seekable equality prefix followed by the one range column.
 * Invariant: equality columns are consumed only while they are the next leftmost index column.
 */
export function compositeAccessPath(
  indexColumns: readonly string[],
  equality: readonly string[],
  range: string | null,
): AccessPath {
  const equalityPrefix: string[] = [];
  let i = 0;
  while (i < indexColumns.length && equality.includes(indexColumns[i]!)) {
    equalityPrefix.push(indexColumns[i]!);
    i += 1;
  }
  const candidate = i < indexColumns.length ? indexColumns[i]! : null;
  const rangeColumn = range !== null && candidate === range ? candidate : null;
  return { equalityPrefix, rangeColumn };
}
