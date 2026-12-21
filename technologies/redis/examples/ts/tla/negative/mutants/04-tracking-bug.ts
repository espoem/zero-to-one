// Faithful copy of Msg and TrackingServer from technologies/redis/examples/ts/lib/nearcache.ts
// with one seeded bug: limit() no longer drops the oldest keys when tracking-table-max-keys is exceeded.
export type Msg =
  | { kind: 'reply'; key: string; value: string | null; seq: number }
  | { kind: 'invalidate'; keys: string[] | null };

export class TrackingServer {
  data = new Map<string, string>();
  table = new Map<string, Set<number>>();
  maxKeys: number;
  dropped: Array<{ key: string; clients: number[] }> = [];
  constructor(maxKeys = 1_000_000) {
    this.maxKeys = maxKeys;
  }
  read(client: number, key: string): string | null {
    let set = this.table.get(key);
    if (!set) {
      set = new Set();
      this.table.delete(key);
      this.table.set(key, set);
    }
    set.add(client);
    this.limit();
    return this.data.get(key) ?? null;
  }
  write(key: string, value: string, writer: number, noloop = false): Map<number, Msg> {
    this.data.set(key, value);
    const out = new Map<number, Msg>();
    for (const c of this.table.get(key) ?? []) {
      if (noloop && c === writer) continue;
      out.set(c, { kind: 'invalidate', keys: [key] });
    }
    this.table.delete(key);
    return out;
  }
  private limit(): void {
    // seeded bug: maxKeys bound is ignored
  }
}
