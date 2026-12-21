export interface DateIsland {
  startDay: number;
  endDay: number;
  length: number;
}

/**
 * Groups integer day offsets into maximal consecutive islands using the
 * SQL row-number difference technique: islandKey = day - rowNumber.
 * Deduplicates input days first to prevent false gaps on repeated dates.
 */
export function findDateIslands(days: readonly number[]): DateIsland[] {
  if (days.length === 0) return [];

  const distinct = Array.from(new Set(days)).sort((a, b) => a - b);
  const groups = new Map<number, { startDay: number; endDay: number; length: number }>();

  for (let i = 0; i < distinct.length; i += 1) {
    const day = distinct[i]!;
    const rowNumber = i + 1;
    const islandKey = day - rowNumber;
    const existing = groups.get(islandKey);
    if (!existing) {
      groups.set(islandKey, { startDay: day, endDay: day, length: 1 });
    } else {
      existing.endDay = day;
      existing.length += 1;
    }
  }

  return Array.from(groups.values()).sort((a, b) => a.startDay - b.startDay);
}

/**
 * Naive O(n log n) single-pass oracle using explicit gap detection (day > prev + 1).
 */
export function findDateIslandsNaive(days: readonly number[]): DateIsland[] {
  if (days.length === 0) return [];
  const sorted = Array.from(new Set(days)).sort((a, b) => a - b);
  const result: DateIsland[] = [];
  let start = sorted[0]!;
  let prev = sorted[0]!;

  for (let i = 1; i < sorted.length; i += 1) {
    const cur = sorted[i]!;
    if (cur === prev + 1) {
      prev = cur;
    } else {
      result.push({ startDay: start, endDay: prev, length: prev - start + 1 });
      start = cur;
      prev = cur;
    }
  }
  result.push({ startDay: start, endDay: prev, length: prev - start + 1 });
  return result;
}
