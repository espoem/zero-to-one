// Faithful copy of FeedRow and InMemoryFeedTable from architecture/system-design/examples/lib/system-design-models.ts
// with one seeded bug: insert() sorts ascending rather than descending.

export interface FeedRow {
  id: number;
  createdAt: number;
  payload: string;
}

export class InMemoryFeedTable {
  private readonly rows: FeedRow[] = [];

  insert(row: FeedRow): void {
    this.rows.push(row);
    // Ordered by (createdAt DESC, id DESC)
    this.rows.sort((a, b) =>
      a.createdAt !== b.createdAt ? a.createdAt - b.createdAt : a.id - b.id,
    ); // Seeded bug: ascending sort instead of (createdAt DESC, id DESC).
  }

  queryOffset(limit: number, offset: number): FeedRow[] {
    return this.rows.slice(offset, offset + limit);
  }

  queryKeyset(
    limit: number,
    cursor?: { createdAt: number; id: number },
  ): { items: FeedRow[]; nextCursor?: { createdAt: number; id: number } } {
    const filtered = cursor
      ? this.rows.filter(
          (r) =>
            r.createdAt < cursor.createdAt ||
            (r.createdAt === cursor.createdAt && r.id < cursor.id),
        )
      : this.rows;
    const items = filtered.slice(0, limit);
    const last = items[items.length - 1];
    return last ? { items, nextCursor: { createdAt: last.createdAt, id: last.id } } : { items };
  }
}
