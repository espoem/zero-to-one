/** Enough to finish a sum, a count, an average and a maximum later. */
export interface Partial {
  readonly count: number;
  readonly sum: number;
  readonly max: number;
}

export type Groups = ReadonlyMap<string, Partial>;

function join(a: Partial | undefined, b: Partial): Partial {
  if (a === undefined) return b;
  return { count: a.count + b.count, sum: a.sum + b.sum, max: Math.max(a.max, b.max) };
}

/** Joins the partial results of several shards. The order does not matter. */
export function mergeGroups(parts: Iterable<Groups>): Groups {
  const merged = new Map<string, Partial>();
  for (const part of parts) {
    // invariant: merged describes all rows of the parts read so far
    for (const [key, partial] of part) merged.set(key, join(merged.get(key), partial));
  }
  return merged;
}

/** What one shard sends: one small partial result for each group. */
export function groupPart(rows: readonly (readonly [key: string, value: number])[]): Groups {
  return mergeGroups(
    rows.map(([key, value]) => new Map([[key, { count: 1, sum: value, max: value }]])),
  );
}

export const average = ({ sum, count }: Partial): number => sum / count;
