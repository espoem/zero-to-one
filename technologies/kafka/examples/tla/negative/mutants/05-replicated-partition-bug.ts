// Seeded bug: identical to ../../../lib/05-replicated-partition.ts except that elect() accepts any living replica.
export interface LogEntry {
  readonly value: string;
  readonly epoch: number;
}

interface Replica {
  log: LogEntry[];
  alive: boolean;
}

/**
 * One partition with in-sync replicas (ISR), eligible leader replicas (ELR) and a high watermark.
 * Every broker keeps its log when it crashes.
 */
export class ReplicatedPartitionBug {
  readonly replicas: Replica[];
  leader: number | null = 0;
  epoch = 0;
  highWatermark = 0;
  isr: number[];
  elr: number[] = [];
  /** How far each follower has fetched from the current leader. Unknown after an election. */
  private fetched = new Map<number, number>();
  private readonly minIsr: number;

  constructor(replicationFactor: number, minIsr: number) {
    this.replicas = Array.from({ length: replicationFactor }, () => ({ log: [], alive: true }));
    this.isr = this.replicas.map((_, id) => id);
    this.minIsr = Math.min(minIsr, replicationFactor);
  }

  /** A write with `acks=all`. It is confirmed once the high watermark has passed it. */
  produce(value: string): 'appended' | 'not-enough-replicas' | 'no-leader' {
    if (this.leader === null) return 'no-leader';
    if (this.isr.length < this.minIsr) return 'not-enough-replicas';
    this.replicas[this.leader]!.log.push({ value, epoch: this.epoch });
    this.advanceHighWatermark();
    return 'appended';
  }

  /** The follower drops records the leader does not have, then copies the next one. */
  replicate(follower: number): void {
    const replica = this.replicas[follower]!;
    if (this.leader === null || follower === this.leader || !replica.alive) return;
    const source = this.replicas[this.leader]!.log;
    const diverged = replica.log.findIndex(
      (entry, i) => entry.value !== source[i]?.value || entry.epoch !== source[i].epoch,
    );
    if (diverged !== -1) replica.log.splice(diverged);
    const next = source[replica.log.length];
    if (next) replica.log.push(next);
    this.fetched.set(follower, replica.log.length);
    if (replica.log.length === source.length && !this.isr.includes(follower)) {
      this.setIsr([...this.isr, follower]);
    }
    this.advanceHighWatermark();
  }

  /** The leader removes a follower that is too slow. */
  dropLagging(follower: number): void {
    if (this.leader === null || follower === this.leader || !this.isr.includes(follower)) return;
    this.setIsr(this.isr.filter((id) => id !== follower));
    this.advanceHighWatermark();
  }

  crash(id: number): void {
    this.replicas[id]!.alive = false;
    this.setIsr(this.isr.filter((member) => member !== id));
    if (this.leader === id) this.elect();
    else this.advanceHighWatermark();
  }

  restart(id: number): void {
    this.replicas[id]!.alive = true;
    if (this.leader === null) this.elect();
  }

  private setIsr(next: number[]): void {
    const removed = this.isr.filter((id) => !next.includes(id));
    this.isr = next;
    // Below the minimum nothing more is committed, so whoever leaves now still has everything.
    this.elr =
      next.length >= this.minIsr
        ? []
        : [...new Set([...this.elr, ...removed])].filter((id) => !next.includes(id));
  }

  private elect(): void {
    const alive = (id: number) => this.replicas[id]!.alive;
    // Seeded bug: unclean election of any living replica.
    const any = this.replicas.findIndex((replica) => replica.alive);
    this.leader = this.isr.find(alive) ?? (any === -1 ? null : any);
    if (this.leader === null) return;
    this.epoch += 1;
    this.fetched.clear();
    if (!this.isr.includes(this.leader)) this.setIsr([...this.isr, this.leader]);
    this.advanceHighWatermark();
  }

  private advanceHighWatermark(): void {
    if (this.leader === null || this.isr.length < this.minIsr) return;
    const ends = this.isr.map((id) =>
      id === this.leader ? this.replicas[id]!.log.length : (this.fetched.get(id) ?? 0),
    );
    this.highWatermark = Math.max(this.highWatermark, Math.min(...ends));
  }
}
