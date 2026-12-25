// Seeded bug: identical to ../../../lib/13-rolling-upgrade.ts except that a new format ignores the members that are stopped.
export interface Server {
  readonly version: number;
  readonly running: boolean;
}

/** A version understands its own data format and the one before it. */
function supports(version: number, format: number): boolean {
  return format === version || format === version - 1;
}

/** Brings a replica set to another version, one member after the other. */
export class RollingUpgradeBug {
  private servers: readonly Server[];
  private current: number;

  constructor(size: number, version: number) {
    this.servers = Array.from({ length: size }, () => ({ version, running: true }));
    this.current = version;
  }

  /** The data format of the whole set (featureCompatibilityVersion). */
  get format(): number {
    return this.current;
  }

  get members(): readonly Server[] {
    return this.servers;
  }

  /** Refuses if fewer than half of the members would remain. */
  stop(id: number): boolean {
    const others = this.servers.filter((server, index) => server.running && index !== id).length;
    const possible = others * 2 > this.servers.length;
    if (possible) this.change(id, { running: false });
    return possible;
  }

  /** Starts a stopped member with a version. The version must understand the data format. */
  start(id: number, version: number): boolean {
    const possible = !this.servers[id]!.running && supports(version, this.current);
    if (possible) this.change(id, { version, running: true });
    return possible;
  }

  /** Every member must understand the new format, also one that is stopped now. */
  setFormat(format: number): boolean {
    const possible = this.servers.every(
      (server) => !server.running || supports(server.version, format),
    );
    if (possible) this.current = format;
    return possible;
  }

  private change(id: number, fields: Partial<Server>): void {
    this.servers = this.servers.map((server, index) =>
      index === id ? { ...server, ...fields } : server,
    );
  }
}
