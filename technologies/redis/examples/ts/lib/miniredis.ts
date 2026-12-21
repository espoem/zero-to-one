// Minimal in-memory command executor shared by the Lua runner and the MULTI/EXEC model.
// Split out from lua.ts so models can import the stateful keyspace without loading fengari.

export type Reply = number | string | null | Reply[] | { ok: string } | { err: string };

export class CommandError extends Error {}

/** Minimal keyspace with the commands our scripts use. Values are strings or hashes. */
export class MiniRedis {
  readonly data = new Map<string, string | Map<string, string>>();
  readonly ttl = new Map<string, number>();
  now = 0;
  log: string[][] = [];

  private alive(k: string): boolean {
    const e = this.ttl.get(k);
    if (e !== undefined && e <= this.now) {
      this.data.delete(k);
      this.ttl.delete(k);
    }
    return this.data.has(k);
  }
  private str(k: string): string | null {
    if (!this.alive(k)) return null;
    const v = this.data.get(k)!;
    if (typeof v !== 'string')
      throw new CommandError('WRONGTYPE Operation against a key holding the wrong kind of value');
    return v;
  }
  private hash(k: string, create: boolean): Map<string, string> | null {
    if (!this.alive(k)) {
      if (!create) return null;
      const m = new Map<string, string>();
      this.data.set(k, m);
      return m;
    }
    const v = this.data.get(k)!;
    if (typeof v === 'string')
      throw new CommandError('WRONGTYPE Operation against a key holding the wrong kind of value');
    return v;
  }
  private incrBy(k: string, by: number): number {
    const cur = this.str(k);
    if (cur !== null && !/^-?\d+$/.test(cur))
      throw new CommandError('ERR value is not an integer or out of range');
    const n = Number(cur ?? '0') + by;
    this.data.set(k, String(n));
    return n;
  }

  exec(argv: string[]): Reply {
    this.log.push(argv);
    const [cmd, ...a] = argv;
    switch (cmd!.toUpperCase()) {
      case 'GET':
        return this.str(a[0]!);
      case 'SET': {
        const [k, v, ...opts] = a;
        const up = opts.map((o) => o.toUpperCase());
        if (up.includes('NX') && this.alive(k!)) return null;
        this.data.set(k!, v!);
        this.ttl.delete(k!);
        const px = up.indexOf('PX');
        if (px >= 0) this.ttl.set(k!, this.now + Number(opts[px + 1]));
        return { ok: 'OK' };
      }
      case 'DEL':
        return a.filter((k) => this.alive(k) && (this.data.delete(k), this.ttl.delete(k), true))
          .length;
      case 'EXISTS':
        return a.filter((k) => this.alive(k)).length;
      case 'INCR':
        return this.incrBy(a[0]!, 1);
      case 'INCRBY':
        return this.incrBy(a[0]!, Number(a[1]));
      case 'DECRBY':
        return this.incrBy(a[0]!, -Number(a[1]));
      case 'PEXPIRE':
        if (!this.alive(a[0]!)) return 0;
        this.ttl.set(a[0]!, this.now + Number(a[1]));
        return 1;
      case 'PTTL':
        if (!this.alive(a[0]!)) return -2;
        return this.ttl.has(a[0]!) ? this.ttl.get(a[0]!)! - this.now : -1;
      case 'HSET': {
        const h = this.hash(a[0]!, true)!;
        let added = 0;
        for (let i = 1; i < a.length; i += 2) {
          if (!h.has(a[i]!)) added++;
          h.set(a[i]!, a[i + 1]!);
        }
        return added;
      }
      case 'HMGET': {
        const h = this.hash(a[0]!, false);
        return a.slice(1).map((f) => h?.get(f) ?? null);
      }
      default:
        throw new CommandError(`ERR unknown command '${cmd}'`);
    }
  }
}
