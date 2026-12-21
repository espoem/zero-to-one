// Faithful copy of resolveSlotOwner from technologies/redis/examples/ts/lib/cluster.ts
// with one seeded bug: a claim wins when its epoch is not higher (lower epoch can overwrite newer owner).
export function resolveSlotOwner(
  current: { node: string; epoch: number },
  claim: { node: string; epoch: number },
) {
  return claim.epoch <= current.epoch ? claim : current;
}
