// Seeded-bug spec: the mutant resolveSlotOwner lets a lower epoch overwrite a newer owner, so slotOwnerAndHashTagRules must fail (exit 12).
// Bounds: slot owners in {n1, n2}, config epochs in {1, 2, 3}, at most 4 claim actions per run. Unmodeled: MOVED/ASK client redirection loops, migration state, CRC16 distribution, and cluster bus messages.
// Implementation: technologies/redis/examples/ts/lib/cluster.ts (resolveSlotOwner, keySlot, checkSameSlot).
import { resolveSlotOwner } from './mutants/11-cluster-bug.ts';
import { keySlot, checkSameSlot } from '../../lib/cluster.ts';

let owner = { node: 'n1', epoch: 1 };
let steps = 0;
let ownershipBreach = false;
let taggingBreach = false;

export const claim = (node: 'n1' | 'n2', epoch: 1 | 2 | 3) => {
  if (steps >= 4) return;
  const claimObj = { node, epoch };
  const next = resolveSlotOwner(owner, claimObj);
  if (claimObj.epoch > owner.epoch) {
    if (next.node !== claimObj.node || next.epoch !== claimObj.epoch) ownershipBreach = true;
  } else if (next.node !== owner.node || next.epoch !== owner.epoch) {
    ownershipBreach = true;
  }
  owner = next;
  steps += 1;
};

export const verifyHashTags = () => {
  if (steps >= 4) return;
  if (keySlot('{user42}:name') !== keySlot('{user42}:email')) taggingBreach = true;
  if (checkSameSlot(['{user42}:name', '{user42}:email']) < 0) taggingBreach = true;
  steps += 1;
};

// Invariant: [Module 11 §5](../../../../modules/11-redis-cluster.md#5-failover-and-the-consistency-it-does-not-give) — a slot ownership claim replaces the current owner only when its configEpoch is strictly higher (last failover wins), and a non-empty hash tag maps keys to the same slot.
export const slotOwnerAndHashTagRules = (): boolean => !ownershipBreach && !taggingBreach;
