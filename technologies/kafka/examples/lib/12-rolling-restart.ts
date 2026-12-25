export interface PartitionPlan {
  readonly replicas: readonly number[];
  readonly minInSync: number;
}

type Broker = 'waiting' | 'stopped' | 'catching-up' | 'done';

/** Chooses which broker may stop next, so that every partition keeps accepting writes. */
export class RollingRestart {
  private readonly partitions: readonly PartitionPlan[];
  private readonly brokers: Map<number, Broker>;

  constructor(partitions: readonly PartitionPlan[]) {
    this.partitions = partitions;
    const ids = new Set(partitions.flatMap(({ replicas }) => replicas));
    this.brokers = new Map([...ids].toSorted((a, b) => a - b).map((id) => [id, 'waiting']));
  }

  /** The replicas that have all committed records. */
  inSync(partition: PartitionPlan): number {
    return partition.replicas.filter((id) => this.isInSync(id)).length;
  }

  /** A broker that may stop now, or `undefined` if the operator must wait or everything is done. */
  next(): number | undefined {
    for (const [id, state] of this.brokers) {
      if (state === 'waiting' && this.mayStop(id)) return id;
    }
    return undefined;
  }

  stop(id: number): boolean {
    if (this.brokers.get(id) !== 'waiting' || !this.mayStop(id)) return false;
    this.brokers.set(id, 'stopped');
    return true;
  }

  start(id: number): void {
    if (this.brokers.get(id) === 'stopped') this.brokers.set(id, 'catching-up');
  }

  caughtUp(id: number): void {
    if (this.brokers.get(id) === 'catching-up') this.brokers.set(id, 'done');
  }

  get finished(): boolean {
    return [...this.brokers.values()].every((state) => state === 'done');
  }

  private isInSync(id: number): boolean {
    const state = this.brokers.get(id);
    return state === 'waiting' || state === 'done';
  }

  private mayStop(id: number): boolean {
    return this.partitions.every(
      (partition) =>
        !partition.replicas.includes(id) ||
        (this.inSync(partition) === partition.replicas.length &&
          partition.replicas.length > partition.minInSync),
    );
  }
}
