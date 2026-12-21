// Faithful copy of Msg and NearCache from technologies/redis/examples/ts/lib/nearcache.ts
// with one seeded bug: onMessage ignores the pending entry's invalidated flag and caches a stale reply.
export type Msg =
  | { kind: 'reply'; key: string; value: string | null; seq: number }
  | { kind: 'invalidate'; keys: string[] | null };

export class NearCache {
  cache = new Map<string, string | null>();
  private pending = new Map<number, { key: string; invalidated: boolean }>();
  private seq = 0;
  readonly safe: boolean;
  constructor(safe = true) {
    this.safe = safe;
  }
  beginRead(key: string): number {
    const seq = ++this.seq;
    if (this.safe) this.pending.set(seq, { key, invalidated: false });
    return seq;
  }
  onMessage(m: Msg): void {
    if (m.kind === 'invalidate') {
      if (m.keys === null) {
        this.cache.clear();
        for (const p of this.pending.values()) p.invalidated = true;
        return;
      }
      for (const key of m.keys) {
        this.cache.delete(key);
        for (const p of this.pending.values()) if (p.key === key) p.invalidated = true;
      }
      return;
    }
    const p = this.pending.get(m.seq);
    if (this.safe && p) {
      this.pending.delete(m.seq);
    }
    this.cache.set(m.key, m.value);
  }
  onDisconnect(): void {
    this.cache.clear();
    for (const p of this.pending.values()) p.invalidated = true;
  }
}
