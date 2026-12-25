export interface Broker {
  readonly id: number;
  readonly rack: string;
}

/**
 * Spreads the replicas of each partition over racks first and over brokers second.
 * The first replica of a list is the preferred leader.
 */
export function placeReplicas(
  brokers: readonly Broker[],
  partitions: number,
  replicationFactor: number,
): number[][] {
  if (replicationFactor > brokers.length) {
    throw new RangeError(`${replicationFactor} replicas need as many brokers`);
  }
  const racks = [...Map.groupBy(brokers, ({ rack }) => rack).values()];
  return Array.from({ length: partitions }, (_, partition) => {
    const round = Math.floor(partition / racks.length);
    const replicas: number[] = [];
    for (let step = 0; replicas.length < replicationFactor; step += 1) {
      const rack = racks[(partition + step) % racks.length]!;
      const inTurn = Array.from(rack, (_, turn) => rack[(round + step + turn) % rack.length]!);
      const broker = inTurn.find(({ id }) => !replicas.includes(id));
      if (broker !== undefined) replicas.push(broker.id);
    }
    return replicas;
  });
}

/** Can every partition still accept writes with `acks=all` after the loss of any one rack? */
export function survivesRackLoss(
  brokers: readonly Broker[],
  assignment: readonly (readonly number[])[],
  minInSync: number,
): boolean {
  const rackOf = new Map(brokers.map(({ id, rack }) => [id, rack]));
  return [...new Set(rackOf.values())].every((lost) =>
    assignment.every(
      (replicas) => replicas.filter((id) => rackOf.get(id) !== lost).length >= minInSync,
    ),
  );
}
