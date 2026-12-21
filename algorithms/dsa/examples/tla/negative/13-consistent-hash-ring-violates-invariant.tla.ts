// Seeded-bug spec: removeNode forgets the membership but keeps the virtual nodes, so keys route to a departed node, so keysMapToMembers must be violated (exit 12).
// Bounds: nodes in {"n1", "n2", "n3"}, 2 virtual nodes per physical node, lookup keys in {"a", "b"}, at most 3
// add/remove operations.
// Unmodeled: load balance across many keys (statistical, covered by the node:test suite).
// Implementation: algorithms/dsa/examples/lib/13-probabilistic-and-caches.ts (ConsistentHashRing, fnv1a).
import { ConsistentHashRing } from './mutants/consistent-ring-remove-bug.ts';

let ring = new ConsistentHashRing(2);
let members: string[] = [];
let steps = 0;

export const addNode = (node: 'n1' | 'n2' | 'n3') => {
  if (steps >= 3) return;
  ring.addNode(node);
  if (!members.includes(node)) members = [...members, node];
  steps += 1;
};

export const removeNode = (node: 'n1' | 'n2' | 'n3') => {
  if (steps >= 3) return;
  ring.removeNode(node);
  members = members.filter((m) => m !== node);
  steps += 1;
};

// Invariant: [Module 13 §5.1](../../../modules/13-probabilistic-data-structures-and-randomized-algorithms.md#1-karger-ring-with-virtual-nodes) — every key maps to a current member (never to a removed node),
// and an empty ring maps nothing.
export const keysMapToMembers = (): boolean =>
  ['a', 'b'].every((key) => {
    const owner = ring.getNode(key);
    return members.length === 0 ? owner === null : owner !== null && members.includes(owner);
  });
