export interface BLinkLeaf {
  id: number;
  keys: number[];
  highKey: number | null;
  rightLink: number | null;
}

export interface BLinkSearchResult {
  found: boolean;
  leafId: number;
  rightLinkHops: number;
}

/**
 * Searches a Lehman-Yao B-link leaf chain starting at `startLeafId`.
 * Whenever `target >= leaf.highKey` (with non-null highKey), follows `rightLink`
 * without re-locking or re-descending from the parent node.
 */
export function bLinkSearch(
  leaves: readonly BLinkLeaf[],
  startLeafId: number,
  target: number,
): BLinkSearchResult {
  const byId = new Map<number, BLinkLeaf>();
  for (const leaf of leaves) byId.set(leaf.id, leaf);

  let currentId: number | null = startLeafId;
  let hops = 0;
  const maxHops = leaves.length;

  while (currentId !== null && hops <= maxHops) {
    const leaf = byId.get(currentId);
    if (!leaf) return { found: false, leafId: currentId, rightLinkHops: hops };

    if (leaf.highKey !== null && target >= leaf.highKey && leaf.rightLink !== null) {
      currentId = leaf.rightLink;
      hops += 1;
      continue;
    }

    let lo = 0;
    let hi = leaf.keys.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >>> 1;
      const val = leaf.keys[mid]!;
      if (val === target) return { found: true, leafId: leaf.id, rightLinkHops: hops };
      if (val < target) lo = mid + 1;
      else hi = mid - 1;
    }
    return { found: false, leafId: leaf.id, rightLinkHops: hops };
  }

  return { found: false, leafId: startLeafId, rightLinkHops: hops };
}

export interface CompositeEntry {
  prefix: string;
  suffix: number;
  rowId: number;
}

/**
 * Models PostgreSQL 18 B-Tree Skip Scan on a composite index ordered by (prefix ASC, suffix ASC).
 * Given a range predicate `minSuffix <= suffix <= maxSuffix` with no leading-column filter,
 * hops across each distinct prefix value and binary-searches inside that prefix slice.
 */
export function btreeSkipScan(
  index: readonly CompositeEntry[],
  minSuffix: number,
  maxSuffix: number,
): { rowIds: number[]; prefixHops: number } {
  const n = index.length;
  const rowIds: number[] = [];
  let pos = 0;
  let prefixHops = 0;

  while (pos < n) {
    const currentPrefix = index[pos]!.prefix;
    prefixHops += 1;

    // Find upper bound of current prefix slice via binary search.
    let pLo = pos;
    let pHi = n;
    while (pLo < pHi) {
      const mid = (pLo + pHi) >>> 1;
      if (index[mid]!.prefix === currentPrefix) pLo = mid + 1;
      else pHi = mid;
    }
    const sliceEnd = pLo;

    // Binary search for first entry with suffix >= minSuffix inside [pos, sliceEnd).
    let lo = pos;
    let hi = sliceEnd;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (index[mid]!.suffix < minSuffix) lo = mid + 1;
      else hi = mid;
    }

    for (let i = lo; i < sliceEnd && index[i]!.suffix <= maxSuffix; i += 1) {
      rowIds.push(index[i]!.rowId);
    }
    pos = sliceEnd;
  }

  return { rowIds, prefixHops };
}
