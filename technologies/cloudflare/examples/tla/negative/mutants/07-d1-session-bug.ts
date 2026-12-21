// Mutant: sessionRead ignores the bookmark version and always reads the lagging replica, returning stale or missing rows.

export interface D1Record {
  id: string;
  data: string;
  version: number;
}

export class D1ReplicaNode {
  public currentVersion = 0;
  private readonly data = new Map<string, D1Record>();

  syncFromPrimary(records: D1Record[], version: number): void {
    this.data.clear();
    for (const r of records) {
      this.data.set(r.id, { ...r });
    }
    this.currentVersion = version;
  }

  read(id: string): D1Record | undefined {
    return this.data.get(id);
  }
}

export class D1DatabaseWithSessions {
  private primaryVersion = 0;
  private readonly primaryData = new Map<string, D1Record>();
  private readonly replicas: D1ReplicaNode[] = [];

  createReplica(): D1ReplicaNode {
    const replica = new D1ReplicaNode();
    replica.syncFromPrimary(Array.from(this.primaryData.values()), this.primaryVersion);
    this.replicas.push(replica);
    return replica;
  }

  write(id: string, data: string): { bookmark: string; record: D1Record } {
    this.primaryVersion++;
    const record: D1Record = { id, data, version: this.primaryVersion };
    this.primaryData.set(id, record);
    const bookmark = `bm_v${this.primaryVersion}`;
    return { bookmark, record };
  }

  sessionRead(
    replica: D1ReplicaNode,
    id: string,
    bookmark?: string,
  ): { record: D1Record | undefined; source: 'replica' | 'primary' } {
    void bookmark;
    return { record: replica.read(id), source: 'replica' };
  }
}
