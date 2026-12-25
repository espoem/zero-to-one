// Seeded bug: identical to ../../../lib/06-stream.ts except that acknowledgeAndDelete() does not ask whether another group needs the entry.
export interface Entry {
  readonly id: number;
  readonly value: string;
}

export interface Delivery extends Entry {
  /** 1 for the first delivery. A high number points to an entry that nobody can handle. */
  readonly attempt: number;
}

interface Pending {
  consumer: string;
  deliveredAt: number;
  attempt: number;
}

interface Group {
  /** Entries after this ID have not been delivered to the group. */
  last: number;
  readonly pending: Map<number, Pending>;
}

/** A log with consumer groups. Each group handles every entry on its own. */
export class StreamBug {
  private readonly entries = new Map<number, string>();
  private readonly groups = new Map<string, Group>();
  private lastId = 0;

  add(value: string): number {
    this.lastId += 1;
    this.entries.set(this.lastId, value);
    return this.lastId;
  }

  createGroup(name: string): void {
    this.groups.set(name, { last: 0, pending: new Map() });
  }

  /** Delivers entries that no consumer of the group has seen, and notes who has them. */
  readNew(name: string, consumer: string, now: number, count: number): Delivery[] {
    const group = this.group(name);
    const found = [...this.entries.keys()].filter((id) => id > group.last).slice(0, count);
    return found.map((id) => {
      group.last = id;
      return this.deliver(group, id, { consumer, deliveredAt: now, attempt: 1 });
    });
  }

  /** Takes over entries that their consumer has held for too long. */
  claim(name: string, consumer: string, now: number, minIdle: number, count: number): Delivery[] {
    const group = this.group(name);
    const claimed: Delivery[] = [];
    for (const [id, { deliveredAt, attempt }] of group.pending) {
      if (claimed.length === count) break;
      if (now - deliveredAt < minIdle) continue;
      if (!this.entries.has(id)) {
        // The entry was trimmed away. Nobody can handle it any more.
        group.pending.delete(id);
        continue;
      }
      const next = { consumer, deliveredAt: now, attempt: attempt + 1 };
      claimed.push(this.deliver(group, id, next));
    }
    return claimed;
  }

  /** Returns false if the entry was not pending, for example after a second confirmation. */
  acknowledge(name: string, id: number): boolean {
    return this.group(name).pending.delete(id);
  }

  /** Confirms, and deletes the entry as soon as no group needs it. Returns true if deleted. */
  acknowledgeAndDelete(name: string, id: number): boolean {
    if (!this.acknowledge(name, id)) return false;
    return this.entries.delete(id);
  }

  /** Keeps only the newest entries, also if somebody still works on the others. */
  trim(length: number): void {
    const surplus = this.entries.size - length;
    for (const id of [...this.entries.keys()].slice(0, Math.max(0, surplus))) {
      this.entries.delete(id);
    }
  }

  has(id: number): boolean {
    return this.entries.has(id);
  }

  /** True if some group has not seen the entry or has not confirmed it. */
  isNeeded(id: number): boolean {
    return [...this.groups.values()].some((group) => id > group.last || group.pending.has(id));
  }

  isNeededBy(name: string, id: number): boolean {
    const group = this.group(name);
    return id > group.last || group.pending.has(id);
  }

  private deliver(group: Group, id: number, pending: Pending): Delivery {
    group.pending.set(id, pending);
    return { id, value: this.entries.get(id) ?? '', attempt: pending.attempt };
  }

  private group(name: string): Group {
    const group = this.groups.get(name);
    if (group === undefined) throw new Error(`NOGROUP ${name}`);
    return group;
  }
}
