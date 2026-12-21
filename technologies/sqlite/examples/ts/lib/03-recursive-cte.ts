// Fixpoint evaluation of a recursive CTE (Module 03 §2.1, https://www.sqlite.org/lang_with.html).
export type CteRow = string | number;

const rowKey = (row: CteRow): string => `${typeof row}:${String(row)}`;

/**
 * Evaluate `initial UNION [ALL] recursive` over a FIFO queue, matching SQLite's documented semantics.
 * Invariant: every row in the result has been fed to `step` exactly once, and with UNION a row
 * already in the result is never enqueued again, which terminates cycles.
 */
export function evalRecursiveCte(
  initial: readonly CteRow[],
  step: (row: CteRow) => readonly CteRow[],
  unionAll: boolean,
  maxRows = 100,
): CteRow[] {
  const queue: CteRow[] = [...initial];
  const result: CteRow[] = [];
  const seen = new Set<string>();
  while (queue.length > 0 && result.length < maxRows) {
    const row = queue.shift() as CteRow;
    const key = rowKey(row);
    if (!unionAll && seen.has(key)) continue;
    if (!unionAll) seen.add(key);
    result.push(row);
    const nextRows = step(row);
    for (const next of nextRows) {
      if (!unionAll && seen.has(rowKey(next))) continue;
      if (result.length + queue.length < maxRows * 2) queue.push(next);
    }
  }
  return result;
}
