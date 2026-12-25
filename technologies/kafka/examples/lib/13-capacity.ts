export interface Workload {
  /** After compression. Network and disk writes must stand the peak. */
  readonly peakMBps: number;
  /** The disk fills at the average speed. */
  readonly averageMBps: number;
  /** How many groups read every record. */
  readonly readers: number;
  readonly replicationFactor: number;
  readonly retentionHours: number;
  /** With tiered storage only this part of the retention time stays on local disks. */
  readonly localRetentionHours?: number;
}

export interface BrokerSize {
  readonly networkMBps: number;
  readonly diskMBps: number;
  readonly diskGB: number;
  /** The share of each resource that the planned load may use, for example 0.6. */
  readonly usable: number;
}

export interface CapacityPlan {
  readonly brokers: number;
  readonly limitedBy: 'network in' | 'network out' | 'disk writes' | 'disk space' | 'replicas';
  readonly localGB: number;
  readonly remoteGB: number;
}

/** Counts the brokers for a load that is spread evenly. One more broker covers a failure. */
export function planCapacity(load: Workload, broker: BrokerSize): CapacityPlan {
  const { peakMBps, averageMBps, readers, replicationFactor, retentionHours } = load;
  const localHours = Math.min(load.localRetentionHours ?? retentionHours, retentionHours);
  const tiered = localHours < retentionHours;
  const gigabytes = (hours: number) => (averageMBps * 3600 * hours) / 1000;
  const localGB = gigabytes(localHours) * replicationFactor;
  const written = peakMBps * replicationFactor;
  // The leader sends every record to its followers, to each reader and to remote storage.
  const sent = peakMBps * (replicationFactor - 1 + readers + (tiered ? 1 : 0));

  const needs = [
    ['network in', written / broker.networkMBps],
    ['network out', sent / broker.networkMBps],
    ['disk writes', written / broker.diskMBps],
    ['disk space', localGB / broker.diskGB],
  ] as const;
  const [limitedBy, largest] = needs.reduce((a, b) => (b[1] > a[1] ? b : a));
  const forLoad = Math.ceil(largest / broker.usable) + 1;
  return {
    brokers: Math.max(forLoad, replicationFactor),
    limitedBy: forLoad < replicationFactor ? 'replicas' : limitedBy,
    localGB,
    // Remote storage keeps one copy; its own redundancy is included in its price.
    remoteGB: tiered ? gigabytes(retentionHours) : 0,
  };
}
