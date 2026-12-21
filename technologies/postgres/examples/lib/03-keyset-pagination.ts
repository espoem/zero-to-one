export interface FeedRow {
  createdAt: number;
  id: number;
  payload: string;
}

export interface KeysetCursor {
  createdAt: number;
  id: number;
}

/**
 * Compares two feed rows in descending order of (createdAt, id).
 * Returns negative if `a` appears before `b`, positive if after, 0 if equal.
 */
export function compareFeedDesc(a: KeysetCursor, b: KeysetCursor): number {
  if (a.createdAt !== b.createdAt) return b.createdAt - a.createdAt;
  return b.id - a.id;
}

/**
 * Deterministic composite keyset pagination matching:
 *   WHERE (created_at, id) < ($cursor_ts, $cursor_id)
 *   ORDER BY created_at DESC, id DESC
 *   LIMIT $limit
 *
 * Rows do not need to be pre-sorted; sorting models the index scan order.
 */
export function keysetSeekPage(
  rows: readonly FeedRow[],
  cursor: KeysetCursor | null,
  limit: number,
): { page: FeedRow[]; nextCursor: KeysetCursor | null } {
  if (limit <= 0) return { page: [], nextCursor: null };

  const ordered = rows.slice().sort(compareFeedDesc);
  const filtered =
    cursor === null
      ? ordered
      : ordered.filter(
          (row) =>
            row.createdAt < cursor.createdAt ||
            (row.createdAt === cursor.createdAt && row.id < cursor.id),
        );

  const page = filtered.slice(0, limit);
  const last = page.at(-1);
  return {
    page,
    nextCursor: last ? { createdAt: last.createdAt, id: last.id } : null,
  };
}
