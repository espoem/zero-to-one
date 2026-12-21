// Mutant: CosmosConsistencyWorld ignores the Session token and serves the lagging replica.
export type CosmosConsistencyBug =
  | 'Strong'
  | 'BoundedStaleness'
  | 'Session'
  | 'ConsistentPrefix'
  | 'Eventual';

export class CosmosConsistencyWorldBug {
  committed: string[] = [];
  replicaVisibleCount = 0;

  write(value: string): number {
    this.committed.push(value);
    return this.committed.length;
  }

  replicateAll(): void {
    this.replicaVisibleCount = this.committed.length;
  }

  setReplicaLag(versions: number): void {
    let visible = this.committed.length - versions;
    if (visible < 0) visible = 0;
    this.replicaVisibleCount = visible;
  }

  committedCount(): number {
    return this.committed.length;
  }

  replicaLag(): number {
    return this.committed.length - this.replicaVisibleCount;
  }

  read(options?: {
    consistency?: CosmosConsistencyBug;
    sessionToken?: number;
    maxStalenessVersions?: number;
  }): { value: string | undefined; lsn: number; stale: boolean } {
    let consistency: CosmosConsistencyBug = 'Eventual';
    let sessionToken = -1;
    let maxStalenessVersions = 100;
    if (options !== undefined) {
      if (options.consistency !== undefined) consistency = options.consistency;
      if (options.sessionToken !== undefined) sessionToken = options.sessionToken;
      if (options.maxStalenessVersions !== undefined) {
        maxStalenessVersions = options.maxStalenessVersions;
      }
    }
    const latest = this.committed.length;
    if (consistency === 'Strong') {
      const value = this.committed[latest - 1];
      return { value, lsn: latest, stale: false };
    }
    if (consistency === 'BoundedStaleness') {
      const bound = maxStalenessVersions;
      if (this.replicaLag() > bound) {
        throw new Error('BoundedStaleness violated');
      }
    }
    // Seeded bug: Session never consults sessionToken, so stale replica reads pass.
    void sessionToken;
    const value = this.committed[this.replicaVisibleCount - 1];
    return { value, lsn: this.replicaVisibleCount, stale: this.replicaVisibleCount < latest };
  }
}
