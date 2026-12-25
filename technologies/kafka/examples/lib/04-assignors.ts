export type Assignment = ReadonlyMap<string, readonly number[]>;

/** Range assignment of one topic: consecutive partitions, and the first members get the remainder. */
export function rangeAssign(members: readonly string[], partitions: number): Assignment {
  const sorted = members.toSorted();
  const share = Math.floor(partitions / sorted.length);
  const remainder = partitions % sorted.length;
  let next = 0;
  return new Map(
    sorted.map((member, index) => {
      const count = share + (index < remainder ? 1 : 0);
      const owned = Array.from({ length: count }, (_, i) => next + i);
      next += count;
      return [member, owned];
    }),
  );
}

/** Balanced assignment of one topic that moves as few partitions as possible. */
export function stickyAssign(
  previous: Assignment,
  members: readonly string[],
  partitions: number,
): Assignment {
  // Members that already own the most partitions get the larger shares, so fewer partitions move.
  // The first sort breaks ties by name, because sorting is stable.
  const ownedCount = (member: string) => previous.get(member)?.length ?? 0;
  const byOwned = members.toSorted().toSorted((a, b) => ownedCount(b) - ownedCount(a));
  const share = Math.floor(partitions / members.length);
  const remainder = partitions % members.length;
  const quota = (index: number) => share + (index < remainder ? 1 : 0);

  const next = new Map(
    byOwned.map((member, index) => [member, (previous.get(member) ?? []).slice(0, quota(index))]),
  );
  const kept = new Set([...next.values()].flat());
  const free = Array.from({ length: partitions }, (_, p) => p).filter((p) => !kept.has(p));
  byOwned.forEach((member, index) => {
    const owned = next.get(member)!;
    owned.push(...free.splice(0, quota(index) - owned.length));
  });
  return next;
}
