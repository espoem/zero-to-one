// Faithful copy of Stream and its helpers from technologies/redis/examples/ts/lib/streams.ts
// with one seeded bug: XAUTOCLAIM skips the entries of other consumers.
// Models of Redis messaging primitives: stream IDs, consumer groups with a PEL, XAUTOCLAIM,
// trimming, the reliable-list-queue pattern, and pub/sub output-buffer limits.

export interface StreamId {
  ms: number;
  seq: number;
}

export const fmt = (id: StreamId): string => `${id.ms}-${id.seq}`;
export function parseId(s: string): StreamId {
  const [ms, seq] = s.split('-');
  return { ms: Number(ms), seq: Number(seq ?? 0) };
}
export function cmpId(a: StreamId, b: StreamId): number {
  return a.ms !== b.ms ? a.ms - b.ms : a.seq - b.seq;
}

/**
 * XADD * ID generation: <unix-ms>-<seq>. IDs are strictly increasing even if the wall clock
 * goes backwards: the server reuses the last ms and increments the sequence.
 */
export function nextAutoId(last: StreamId, nowMs: number): StreamId {
  if (nowMs > last.ms) return { ms: nowMs, seq: 0 };
  return { ms: last.ms, seq: last.seq + 1 };
}

export interface Entry {
  id: StreamId;
  fields: Record<string, string>;
}

interface Pending {
  consumer: string;
  deliveredAt: number;
  deliveries: number;
}

export interface Group {
  lastDelivered: StreamId;
  pel: Map<string, Pending>; // id -> pending info, ordered by insertion = id order
}

export class Stream {
  entries: Entry[] = [];
  last: StreamId = { ms: 0, seq: 0 };
  groups = new Map<string, Group>();
  now = 0;

  xadd(fields: Record<string, string>, opts: { id?: string; maxlen?: number } = {}): string {
    let id: StreamId;
    if (opts.id) {
      id = parseId(opts.id);
      if (cmpId(id, this.last) <= 0) {
        throw new Error(
          'ERR The ID specified in XADD is equal or smaller than the target stream top item',
        );
      }
    } else id = nextAutoId(this.last, this.now);
    this.entries.push({ id, fields });
    this.last = id;
    if (opts.maxlen !== undefined && this.entries.length > opts.maxlen) {
      this.entries.splice(0, this.entries.length - opts.maxlen);
    }
    return fmt(id);
  }

  xgroupCreate(name: string, start: '$' | '0'): void {
    if (this.groups.has(name)) throw new Error('BUSYGROUP Consumer Group name already exists');
    this.groups.set(name, {
      lastDelivered: start === '$' ? { ...this.last } : { ms: 0, seq: 0 },
      pel: new Map(),
    });
  }

  private group(name: string): Group {
    const g = this.groups.get(name);
    if (!g) throw new Error('NOGROUP No such key or consumer group');
    return g;
  }

  /** XREADGROUP GROUP g c COUNT n STREAMS s > : new entries, recorded in the PEL. */
  readNew(group: string, consumer: string, count: number): Entry[] {
    const g = this.group(group);
    const out = this.entries.filter((e) => cmpId(e.id, g.lastDelivered) > 0).slice(0, count);
    for (const e of out) {
      g.lastDelivered = e.id;
      g.pel.set(fmt(e.id), { consumer, deliveredAt: this.now, deliveries: 1 });
    }
    return out;
  }

  /** XREADGROUP … STREAMS s 0 : this consumer's own pending entries (crash recovery). */
  readOwnPending(group: string, consumer: string): Array<Entry | { id: StreamId; deleted: true }> {
    const g = this.group(group);
    return [...g.pel]
      .filter(([, p]) => p.consumer === consumer)
      .map(
        ([id]) =>
          this.entries.find((e) => fmt(e.id) === id) ?? { id: parseId(id), deleted: true as const },
      );
  }

  xack(group: string, ...ids: string[]): number {
    const g = this.group(group);
    return ids.filter((id) => g.pel.delete(id)).length;
  }

  /**
   * XAUTOCLAIM key group consumer min-idle-time start COUNT n : transfers ownership of entries
   * idle for at least min-idle and bumps their delivery counter. Entries trimmed from the
   * stream are removed from the PEL and reported as deleted.
   */
  xautoclaim(
    group: string,
    consumer: string,
    minIdle: number,
    count = 100,
  ): { claimed: Entry[]; deleted: string[] } {
    const g = this.group(group);
    const claimed: Entry[] = [];
    const deleted: string[] = [];
    for (const [id, p] of g.pel) {
      if (claimed.length >= count) break;
      const e = this.entries.find((x) => fmt(x.id) === id);
      if (!e) {
        g.pel.delete(id);
        deleted.push(id);
        continue;
      }
      if (this.now - p.deliveredAt < minIdle) continue;
      if (p.consumer !== consumer) continue;
      p.deliveredAt = this.now;
      p.deliveries++;
      claimed.push(e);
    }
    return { claimed, deleted };
  }

  pending(group: string, id: string): Pending | undefined {
    return this.group(group).pel.get(id);
  }

  /** Consumer-group lag: entries added after the group's last delivered ID. */
  lag(group: string): number {
    const g = this.group(group);
    return this.entries.filter((e) => cmpId(e.id, g.lastDelivered) > 0).length;
  }
}
