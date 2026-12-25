// Seeded bug: identical to ../../../lib/11-slot-routing.ts except that finishMigration() does not send the changes since the copy.
export type Answer = { readonly ok: true } | { readonly movedTo: number };

interface Migration {
  readonly to: number;
  readonly copy: readonly string[];
  readonly changes: string[];
}

/** The servers of a cluster. Each slot belongs to one of them, and only this one accepts writes. */
export class SlotServersBug {
  private readonly owners = new Map<number, number>();
  /** The writes that a server has, by `server/slot`. */
  private readonly stored = new Map<string, string[]>();
  private readonly migrations = new Map<number, Migration>();

  assign(slot: number, server: number): void {
    this.owners.set(slot, server);
  }

  ownerOf(slot: number): number {
    const owner = this.owners.get(slot);
    if (owner === undefined) throw new Error(`CLUSTERDOWN slot ${slot} is not served`);
    return owner;
  }

  dataOf(slot: number, server: number = this.ownerOf(slot)): readonly string[] {
    return this.stored.get(`${server}/${slot}`) ?? [];
  }

  write(server: number, slot: number, value: string): Answer {
    const owner = this.ownerOf(slot);
    if (server !== owner) return { movedTo: owner };
    this.stored.set(`${server}/${slot}`, [...this.dataOf(slot), value]);
    this.migrations.get(slot)?.changes.push(value);
    return { ok: true };
  }

  /** Copies the slot in the background. The old owner goes on serving it. */
  startMigration(slot: number, to: number): void {
    if (to === this.ownerOf(slot)) return;
    this.migrations.set(slot, { to, copy: [...this.dataOf(slot)], changes: [] });
  }

  /** Sends the changes since the copy and hands the slot over in one step. */
  finishMigration(slot: number): void {
    const migration = this.migrations.get(slot);
    if (migration === undefined) return;
    const { to, copy } = migration;
    this.stored.set(`${to}/${slot}`, [...copy]);
    this.stored.delete(`${this.ownerOf(slot)}/${slot}`);
    this.owners.set(slot, to);
    this.migrations.delete(slot);
  }

  /** The old owner still has everything, so nothing has to be repaired. */
  cancelMigration(slot: number): void {
    this.migrations.delete(slot);
  }
}

/** Remembers which server has which slot, and learns from the answer MOVED. */
export class ClusterClientBug {
  redirections = 0;
  private readonly known = new Map<number, number>();
  private readonly servers: SlotServersBug;
  private readonly firstServer: number;

  constructor(servers: SlotServersBug, firstServer: number) {
    this.servers = servers;
    this.firstServer = firstServer;
  }

  write(slot: number, value: string): void {
    const server = this.known.get(slot) ?? this.firstServer;
    const answer = this.servers.write(server, slot, value);
    if ('ok' in answer) return;
    this.redirections += 1;
    this.known.set(slot, answer.movedTo);
    this.write(slot, value);
  }
}
