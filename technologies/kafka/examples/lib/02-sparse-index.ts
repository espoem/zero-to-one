export interface IndexEntry {
  readonly offset: number;
  readonly position: number;
}

/**
 * Returns the last entry whose offset is not greater than `target`. A broker starts scanning the
 * segment file at that position. Entries must be sorted by offset.
 */
export function sparseIndexLookup(
  entries: readonly IndexEntry[],
  baseOffset: number,
  target: number,
): IndexEntry {
  let low = 0;
  let high = entries.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (entries[middle]!.offset <= target) low = middle + 1;
    else high = middle;
  }
  return entries[low - 1] ?? { offset: baseOffset, position: 0 };
}
